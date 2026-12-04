create schema if not exists private;

create table if not exists public.roulette_rounds (
  id uuid primary key default gen_random_uuid(),
  round_no bigint generated always as identity unique,
  status text not null default 'open' check (status in ('open','locked','settled','cancelled')),
  opens_at timestamptz not null default now(),
  locks_at timestamptz not null,
  settled_at timestamptz,
  outcome text check (outcome in ('melon','grape','seven')),
  created_at timestamptz not null default now()
);

create table if not exists public.roulette_bets (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.roulette_rounds(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  selection text not null check (selection in ('melon','grape','seven')),
  amount bigint not null check (amount > 0 and amount <= 1000000),
  payout bigint not null default 0 check (payout >= 0),
  status text not null default 'placed' check (status in ('placed','won','lost','refunded')),
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

create index if not exists roulette_rounds_status_locks_idx on public.roulette_rounds(status, locks_at);
create index if not exists roulette_bets_round_user_idx on public.roulette_bets(round_id, user_id);
create index if not exists roulette_bets_user_created_idx on public.roulette_bets(user_id, created_at desc);

alter table public.roulette_rounds enable row level security;
alter table public.roulette_bets enable row level security;

drop policy if exists "roulette rounds readable by authenticated" on public.roulette_rounds;
create policy "roulette rounds readable by authenticated" on public.roulette_rounds
for select to authenticated using (true);

drop policy if exists "users read own roulette bets" on public.roulette_bets;
create policy "users read own roulette bets" on public.roulette_bets
for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.roulette_rounds, public.roulette_bets from anon, authenticated;
grant select on public.roulette_rounds, public.roulette_bets to authenticated;

create or replace function private.roulette_settle_due_rounds()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_round public.roulette_rounds%rowtype;
  v_bet public.roulette_bets%rowtype;
  v_roll integer;
  v_outcome text;
  v_payout bigint;
begin
  for v_round in
    select * from public.roulette_rounds
    where status = 'open' and locks_at <= clock_timestamp()
    order by locks_at, round_no
    for update skip locked
  loop
    update public.roulette_rounds set status = 'locked' where id = v_round.id;
    v_roll := get_byte(gen_random_bytes(1), 0);
    if v_roll < 10 then v_outcome := 'seven';
    elsif v_roll < 55 then v_outcome := 'melon';
    else v_outcome := 'grape';
    end if;

    for v_bet in
      select * from public.roulette_bets where round_id = v_round.id and status = 'placed' for update
    loop
      if v_bet.selection = v_outcome then
        v_payout := v_bet.amount * case when v_outcome = 'seven' then 8 else 2 end;
        perform public.roulette_apply_wallet(
          v_bet.user_id, v_payout, v_bet.id::text || ':win', 'roulette_win',
          jsonb_build_object('round_id', v_round.id, 'bet_id', v_bet.id, 'outcome', v_outcome)
        );
        update public.roulette_bets set status = 'won', payout = v_payout, settled_at = clock_timestamp()
        where id = v_bet.id;
      else
        update public.roulette_bets set status = 'lost', payout = 0, settled_at = clock_timestamp()
        where id = v_bet.id;
      end if;
    end loop;

    update public.roulette_rounds set status = 'settled', outcome = v_outcome, settled_at = clock_timestamp()
    where id = v_round.id;
  end loop;
end;
$$;

create or replace function private.roulette_ensure_current_round()
returns public.roulette_rounds
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_round public.roulette_rounds%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended('vox-royale-roulette-77', 0));
  perform private.roulette_settle_due_rounds();
  select * into v_round from public.roulette_rounds
  where status = 'open' and locks_at > clock_timestamp()
  order by round_no desc limit 1 for update;
  if not found then
    insert into public.roulette_rounds(status, opens_at, locks_at)
    values ('open', clock_timestamp(), clock_timestamp() + interval '15 seconds')
    returning * into v_round;
  end if;
  return v_round;
end;
$$;

create or replace function public.roulette_get_state()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_round public.roulette_rounds%rowtype;
  v_balance bigint;
  v_bets jsonb;
  v_history jsonb;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  perform private.roulette_settle_due_rounds();
  v_round := private.roulette_ensure_current_round();
  select coins into v_balance from public.profiles where id = v_uid;
  if not found then raise exception 'PROFILE_NOT_FOUND'; end if;
  select coalesce(jsonb_object_agg(selection, amount), '{}'::jsonb) into v_bets
  from (
    select selection, sum(amount)::bigint as amount from public.roulette_bets
    where round_id = v_round.id and user_id = v_uid group by selection
  ) b;
  select coalesce(jsonb_agg(jsonb_build_object('round_no', r.round_no, 'outcome', r.outcome, 'settled_at', r.settled_at)
    order by r.round_no desc), '[]'::jsonb) into v_history
  from (
    select round_no, outcome, settled_at from public.roulette_rounds
    where status = 'settled' order by round_no desc limit 12
  ) r;
  return jsonb_build_object(
    'round_id', v_round.id, 'round_no', v_round.round_no, 'locks_at', v_round.locks_at,
    'server_now', clock_timestamp(), 'balance', v_balance, 'bets', v_bets, 'history', v_history
  );
end;
$$;

create or replace function public.roulette_place_bet(p_selection text, p_amount bigint, p_idempotency_key text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_round public.roulette_rounds%rowtype;
  v_existing public.roulette_bets%rowtype;
  v_bet public.roulette_bets%rowtype;
  v_balance bigint;
  v_total bigint;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_selection not in ('melon','grape','seven') then raise exception 'INVALID_SELECTION'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then raise exception 'INVALID_AMOUNT'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 or length(p_idempotency_key) > 100 then
    raise exception 'INVALID_IDEMPOTENCY_KEY';
  end if;
  select * into v_existing from public.roulette_bets
  where idempotency_key = p_idempotency_key and user_id = v_uid;
  if found then
    select coins into v_balance from public.profiles where id = v_uid;
    return jsonb_build_object('bet_id', v_existing.id, 'balance', v_balance, 'duplicate', true);
  end if;
  v_round := private.roulette_ensure_current_round();
  select * into v_round from public.roulette_rounds where id = v_round.id for update;
  if v_round.status <> 'open' or v_round.locks_at <= clock_timestamp() then raise exception 'BETTING_CLOSED'; end if;
  select coalesce(sum(amount),0)::bigint into v_total from public.roulette_bets
  where round_id = v_round.id and user_id = v_uid;
  if v_total + p_amount > 20000000 then raise exception 'ROUND_BET_LIMIT'; end if;
  insert into public.roulette_bets(round_id, user_id, selection, amount, idempotency_key)
  values (v_round.id, v_uid, p_selection, p_amount, p_idempotency_key) returning * into v_bet;
  perform public.roulette_apply_wallet(
    v_uid, -p_amount, v_bet.id::text || ':debit', 'roulette_bet',
    jsonb_build_object('round_id', v_round.id, 'bet_id', v_bet.id, 'selection', p_selection)
  );
  select coins into v_balance from public.profiles where id = v_uid;
  return jsonb_build_object('bet_id', v_bet.id, 'round_id', v_round.id, 'balance', v_balance, 'duplicate', false);
end;
$$;

revoke all on function public.roulette_get_state() from public, anon;
revoke all on function public.roulette_place_bet(text, bigint, text) from public, anon;
grant execute on function public.roulette_get_state() to authenticated;
grant execute on function public.roulette_place_bet(text, bigint, text) to authenticated;

revoke all on function private.roulette_settle_due_rounds() from public, anon, authenticated;
revoke all on function private.roulette_ensure_current_round() from public, anon, authenticated;

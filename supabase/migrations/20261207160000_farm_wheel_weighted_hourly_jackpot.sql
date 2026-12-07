create schema if not exists private;

create table if not exists private.farm_wheel_jackpot_state (
  singleton boolean primary key default true check (singleton),
  scheduled_at timestamptz not null,
  last_awarded_at timestamptz
);

insert into private.farm_wheel_jackpot_state (singleton, scheduled_at, last_awarded_at)
values (true, date_trunc('hour', clock_timestamp()) + random() * interval '1 hour', null)
on conflict (singleton) do nothing;

update public.app_settings
set value = coalesce(value, '{}'::jsonb) || jsonb_build_object(
  'chance_chicken', 0,
  'chance_octopus', 200,
  'chance_fish', 600,
  'chance_meat', 1200,
  'chance_grapes', 2000,
  'chance_lettuce', 2000,
  'chance_corn', 2000,
  'chance_strawberry', 2000,
  'mult_chicken', 45,
  'mult_octopus', 25,
  'mult_fish', 15,
  'mult_meat', 10,
  'mult_grapes', 5,
  'mult_lettuce', 5,
  'mult_corn', 5,
  'mult_strawberry', 5
), updated_at = now()
where key = 'farm_wheel_game' or setting_key = 'farm_wheel_game';

create or replace function private.farm_wheel_play_round_core(p_bets jsonb, p_idempotency_key text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  actor uuid := auth.uid();
  item record;
  total bigint := 0;
  win_amount bigint := 0;
  balance_now bigint;
  result_id uuid;
  roll integer;
  outcome text;
  cfg jsonb;
  chance_total integer := 0;
  weights integer[] := array[0,200,600,1200,2000,2000,2000,2000];
  ids text[] := array['chicken','octopus','fish','meat','grapes','lettuce','corn','strawberry'];
  defaults integer[] := array[0,200,600,1200,2000,2000,2000,2000];
  mult numeric;
  index_no integer := 0;
  cursor_value integer := 0;
  v_bytes bytea;
  v_raw bigint;
  v_limit bigint;
  v_now timestamptz;
  v_last_outcome text;
  v_previous_outcome text;
  v_jackpot_scheduled_at timestamptz;
  v_jackpot_last_awarded_at timestamptz;
  v_slot_start timestamptz;
  v_slot_end timestamptz;
  v_hourly_jackpot boolean := false;
begin
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 16 or length(p_idempotency_key) > 80 then
    raise exception 'INVALID_IDEMPOTENCY_KEY';
  end if;
  if jsonb_typeof(p_bets) <> 'array' or jsonb_array_length(p_bets) < 1 or jsonb_array_length(p_bets) > 6 then
    raise exception 'INVALID_BETS';
  end if;

  select value into cfg
  from public.app_settings
  where key = 'farm_wheel_game'
  order by updated_at desc
  limit 1;
  if coalesce((cfg->>'enabled')::boolean, true) = false then
    raise exception 'GAME_DISABLED';
  end if;

  for item in
    select selection, amount
    from jsonb_to_recordset(p_bets) as x(selection text, amount bigint)
  loop
    if item.selection not in ('chicken','octopus','fish','meat','grapes','lettuce','corn','strawberry')
       or item.amount is null or item.amount <= 0 or item.amount > 10000000 then
      raise exception 'INVALID_BET';
    end if;
    if exists (
      select 1 from jsonb_to_recordset(p_bets) as y(selection text, amount bigint)
      where y.selection = item.selection
      group by y.selection having count(*) > 1
    ) then
      raise exception 'DUPLICATE_SELECTION';
    end if;
    total := total + item.amount;
  end loop;
  if total > 20000000 then
    raise exception 'ROUND_BET_LIMIT';
  end if;

  select coins into balance_now
  from public.profiles
  where id = actor
  for update;
  if not found then
    raise exception 'PROFILE_NOT_FOUND';
  end if;

  select id, payout into result_id, win_amount
  from public.farm_wheel_rounds
  where user_id = actor and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object(
      'round_id', result_id,
      'balance', balance_now,
      'staked', total,
      'won', win_amount,
      'outcome', (select outcome from public.farm_wheel_rounds where id = result_id),
      'duplicate', true
    );
  end if;
  if balance_now < total then
    raise exception 'INSUFFICIENT_FUNDS';
  end if;

  v_now := clock_timestamp();

  -- One globally shared x45 result is scheduled at a random time in each hour.
  -- The row lock serializes simultaneous rounds so the hourly result cannot be duplicated.
  insert into private.farm_wheel_jackpot_state (singleton, scheduled_at, last_awarded_at)
  values (true, date_trunc('hour', v_now) + random() * interval '1 hour', null)
  on conflict (singleton) do nothing;

  select scheduled_at, last_awarded_at
  into v_jackpot_scheduled_at, v_jackpot_last_awarded_at
  from private.farm_wheel_jackpot_state
  where singleton = true
  for update;

  if v_jackpot_scheduled_at < date_trunc('hour', v_now) then
    v_slot_start := greatest(
      date_trunc('hour', v_now),
      coalesce(v_jackpot_last_awarded_at + interval '1 hour', date_trunc('hour', v_now))
    );
    v_slot_end := date_trunc('hour', v_now) + interval '1 hour';
    if v_slot_start >= v_slot_end then
      v_slot_start := v_slot_end;
      v_slot_end := v_slot_start + interval '1 hour';
    end if;
    v_jackpot_scheduled_at := v_slot_start + random() * (v_slot_end - v_slot_start);
    update private.farm_wheel_jackpot_state
    set scheduled_at = v_jackpot_scheduled_at
    where singleton = true;
  end if;

  if v_now >= v_jackpot_scheduled_at
     and (v_jackpot_last_awarded_at is null or v_now >= v_jackpot_last_awarded_at + interval '1 hour') then
    v_hourly_jackpot := true;
    outcome := 'chicken';
    update private.farm_wheel_jackpot_state
    set last_awarded_at = v_now,
        scheduled_at = date_trunc('hour', v_now) + interval '1 hour' + random() * interval '1 hour'
    where singleton = true;
  else
    -- Normal prize distribution: x5=80%, x10=12%, x15=6%, x25=2%.
    for index_no in 1..8 loop
      weights[index_no] := greatest(
        0,
        least(10000, coalesce((cfg->('chance_' || ids[index_no]))::integer, defaults[index_no]))
      );
    end loop;
    -- x45 is reserved for the hourly server-side jackpot only.
    weights[1] := 0;

    -- Avoid a third identical consecutive result for the same player.
    select
      (array_agg(recent.outcome order by recent.created_at desc, recent.id desc))[1],
      (array_agg(recent.outcome order by recent.created_at desc, recent.id desc))[2]
    into v_last_outcome, v_previous_outcome
    from (
      select outcome, created_at, id
      from public.farm_wheel_rounds
      where user_id = actor
      order by created_at desc, id desc
      limit 2
    ) recent;

    if v_last_outcome is not null and v_last_outcome = v_previous_outcome then
      for index_no in 1..8 loop
        if ids[index_no] = v_last_outcome then
          weights[index_no] := 0;
        end if;
      end loop;
    end if;

    for index_no in 1..8 loop
      chance_total := chance_total + weights[index_no];
    end loop;
    if chance_total <= 0 then
      raise exception 'INVALID_GAME_WEIGHTS';
    end if;

    -- Cryptographically secure weighted result; the browser never selects the winning food.
    v_limit := floor(4294967296::numeric / chance_total) * chance_total;
    loop
      v_bytes := extensions.gen_random_bytes(4);
      v_raw := get_byte(v_bytes,0)::bigint * 16777216
        + get_byte(v_bytes,1)::bigint * 65536
        + get_byte(v_bytes,2)::bigint * 256
        + get_byte(v_bytes,3)::bigint;
      exit when v_raw < v_limit;
    end loop;
    roll := (v_raw % chance_total)::integer;
    cursor_value := 0;
    for index_no in 1..8 loop
      cursor_value := cursor_value + weights[index_no];
      if roll < cursor_value then
        outcome := ids[index_no];
        exit;
      end if;
    end loop;
  end if;

  mult := greatest(
    1,
    least(
      1000,
      coalesce(
        (cfg->('mult_' || outcome))::numeric,
        case outcome
          when 'chicken' then 45
          when 'octopus' then 25
          when 'fish' then 15
          when 'meat' then 10
          else 5
        end
      )
    )
  );
  select coalesce(sum(amount), 0) * mult
  into win_amount
  from jsonb_to_recordset(p_bets) as x(selection text, amount bigint)
  where selection = outcome;

  update public.profiles
  set coins = coins - total + win_amount, updated_at = now()
  where id = actor
  returning coins into balance_now;

  insert into public.farm_wheel_rounds(user_id, idempotency_key, bets, outcome, staked, payout)
  values(actor, p_idempotency_key, p_bets, outcome, total, win_amount)
  returning id into result_id;

  insert into public.coin_ledger(sender_id, recipient_id, amount, kind)
  values(actor, actor, total, 'farm_wheel_bet');
  if win_amount > 0 then
    insert into public.coin_ledger(sender_id, recipient_id, amount, kind)
    values(actor, actor, win_amount, 'farm_wheel_win');
  end if;

  return jsonb_build_object(
    'round_id', result_id,
    'balance', balance_now,
    'staked', total,
    'won', win_amount,
    'outcome', outcome,
    'hourly_jackpot', v_hourly_jackpot,
    'duplicate', false
  );
end
$$;

revoke all on function private.farm_wheel_play_round_core(jsonb,text) from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.farm_wheel_play_round_core(jsonb,text) to authenticated;

create or replace function public.farm_wheel_play_round(p_bets jsonb, p_idempotency_key text)
returns jsonb
language sql
security invoker
set search_path = pg_catalog, public, private
as $farmwheel$
  select private.farm_wheel_play_round_core(p_bets, p_idempotency_key);
$farmwheel$;

revoke all on function public.farm_wheel_play_round(jsonb,text) from public, anon;
grant execute on function public.farm_wheel_play_round(jsonb,text) to authenticated;

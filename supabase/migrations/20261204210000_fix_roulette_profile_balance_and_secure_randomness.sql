-- Keep roulette balances identical to the coins shown by the VOX ROYALE app.
-- The app's active wallet/profile UI reads profiles.coins.
create or replace function public.roulette_apply_wallet(
  p_user_id uuid, p_delta bigint, p_reference_id text,
  p_transaction_type text, p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  v_coins bigint;
  v_existing uuid;
begin
  if p_user_id is null or p_reference_id is null or length(p_reference_id) = 0 or p_delta = 0 then
    raise exception 'INVALID_WALLET_ADJUSTMENT';
  end if;
  if p_transaction_type not in ('roulette_bet', 'roulette_win', 'roulette_refund') then
    raise exception 'INVALID_TRANSACTION_TYPE';
  end if;
  select p.coins into v_coins from public.profiles p where p.id = p_user_id for update;
  if not found then raise exception 'PROFILE_NOT_FOUND'; end if;
  select id into v_existing from public.wallet_transactions
  where reference_type = 'roulette' and reference_id = p_reference_id;
  if found then return jsonb_build_object('balance', v_coins, 'duplicate', true); end if;
  if v_coins + p_delta < 0 then raise exception 'INSUFFICIENT_FUNDS'; end if;
  v_coins := v_coins + p_delta;
  update public.profiles set coins = v_coins, updated_at = now() where id = p_user_id;
  insert into public.wallets(user_id, coins, diamonds, updated_at)
  select p.id, v_coins, coalesce(p.diamonds, 0), now()
  from public.profiles p where p.id = p_user_id
  on conflict (user_id) do update set coins = excluded.coins, updated_at = now();
  insert into public.wallet_transactions(user_id, transaction_type, amount, currency, reference_type, reference_id, metadata)
  values (p_user_id, p_transaction_type, p_delta, 'coins', 'roulette', p_reference_id, coalesce(p_metadata, '{}'::jsonb));
  return jsonb_build_object('balance', v_coins, 'duplicate', false);
end;
$function$;
revoke all on function public.roulette_apply_wallet(uuid,bigint,text,text,jsonb) from public, anon, authenticated;

-- Enforce pool solvency for every possible result before accepting a bet.
-- This lets the outcome remain independent of player betting patterns.
create or replace function public.roulette_place_bet(p_selection text, p_amount bigint, p_idempotency_key text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $function$
declare
  v_uid uuid := auth.uid();
  v_round public.roulette_rounds%rowtype;
  v_existing public.roulette_bets%rowtype;
  v_bet public.roulette_bets%rowtype;
  v_balance bigint;
  v_total bigint;
  v_settings jsonb;
  v_house bigint;
  v_pool_contribution bigint;
  v_pool bigint;
  v_max_liability bigint;
  v_mult_melon integer;
  v_mult_grape integer;
  v_mult_seven integer;
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then raise exception 'AUTH_REQUIRED'; end if;
  select s.value into v_settings from public.app_settings s
  where s.key = 'roulette_game' or s.setting_key = 'roulette_game'
  order by s.updated_at desc limit 1;
  if coalesce((v_settings->>'enabled')::boolean, true) = false then raise exception 'GAME_DISABLED'; end if;
  if p_selection not in ('melon','grape','seven') then raise exception 'INVALID_SELECTION'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then raise exception 'INVALID_AMOUNT'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 or length(p_idempotency_key) > 100 then raise exception 'INVALID_IDEMPOTENCY_KEY'; end if;
  select * into v_existing from public.roulette_bets where idempotency_key = p_idempotency_key and user_id = v_uid;
  if found then
    select coins into v_balance from public.profiles where id = v_uid;
    if not found then raise exception 'PROFILE_NOT_FOUND'; end if;
    return jsonb_build_object('bet_id', v_existing.id, 'balance', v_balance, 'duplicate', true);
  end if;
  v_round := private.roulette_ensure_current_round();
  select * into v_round from public.roulette_rounds where id = v_round.id for update;
  if v_round.status <> 'open' or v_round.locks_at <= clock_timestamp() then raise exception 'BETTING_CLOSED'; end if;
  select coalesce(sum(amount),0)::bigint into v_total from public.roulette_bets where round_id = v_round.id and user_id = v_uid;
  if v_total + p_amount > 20000000 then raise exception 'ROUND_BET_LIMIT'; end if;
  v_mult_melon := greatest(1,least(50,coalesce(nullif(v_settings->>'payout_melon','')::integer,2)));
  v_mult_grape := greatest(1,least(50,coalesce(nullif(v_settings->>'payout_grape','')::integer,2)));
  v_mult_seven := greatest(1,least(50,coalesce(nullif(v_settings->>'payout_seven','')::integer,8)));
  v_house := floor(p_amount * 0.10)::bigint;
  v_pool_contribution := p_amount - v_house;
  select prize_pool into v_pool from private.roulette_treasury where id = 1 for update;
  if not found then raise exception 'TREASURY_NOT_FOUND'; end if;
  select greatest(
    (coalesce(sum(amount) filter(where selection='melon'),0) + case when p_selection='melon' then p_amount else 0 end) * v_mult_melon,
    (coalesce(sum(amount) filter(where selection='grape'),0) + case when p_selection='grape' then p_amount else 0 end) * v_mult_grape,
    (coalesce(sum(amount) filter(where selection='seven'),0) + case when p_selection='seven' then p_amount else 0 end) * v_mult_seven
  )::bigint into v_max_liability
  from public.roulette_bets where round_id = v_round.id and status = 'placed';
  if v_max_liability > v_pool + v_pool_contribution then raise exception 'POOL_LIMIT'; end if;
  insert into public.roulette_bets(round_id,user_id,selection,amount,idempotency_key)
  values(v_round.id,v_uid,p_selection,p_amount,p_idempotency_key) returning * into v_bet;
  perform public.roulette_apply_wallet(v_uid,-p_amount,v_bet.id::text||':debit','roulette_bet',
    jsonb_build_object('round_id',v_round.id,'bet_id',v_bet.id,'selection',p_selection));
  update private.roulette_treasury
  set prize_pool=prize_pool+v_pool_contribution,house_profit=house_profit+v_house,
      total_bets=total_bets+p_amount,updated_at=clock_timestamp()
  where id=1;
  select coins into v_balance from public.profiles where id=v_uid;
  return jsonb_build_object('bet_id',v_bet.id,'round_id',v_bet.round_id,'balance',v_balance,'duplicate',false);
end;
$function$;
revoke all on function public.roulette_place_bet(text,bigint,text) from public, anon;
grant execute on function public.roulette_place_bet(text,bigint,text) to authenticated;

-- Return the exact balance used by the app wallet UI.
create or replace function public.roulette_get_room_state()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_uid uuid := auth.uid();
  v_state jsonb;
  v_round_id uuid;
  v_players jsonb := '[]'::jsonb;
  v_leaderboard jsonb := '[]'::jsonb;
  v_me jsonb;
  v_balance bigint;
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then raise exception 'AUTH_REQUIRED'; end if;
  v_state := public.roulette_get_state();
  v_round_id := nullif(v_state->>'round_id','')::uuid;
  select p.coins into v_balance from public.profiles p where p.id=v_uid;
  if not found then raise exception 'PROFILE_NOT_FOUND'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id',q.user_id,'name',q.name,'avatar',q.avatar,'total_bet',q.total_bet,'bets',q.bets,'me',q.user_id=v_uid
  ) order by q.total_bet desc,q.name),'[]'::jsonb) into v_players
  from (
    select b.user_id,
      coalesce(nullif(p.display_name,''),nullif(p.name,''),p.username,'عضو') name,
      coalesce(nullif(p.avatar_url,''),nullif(p.avatar,''),'') avatar,
      sum(b.amount)::bigint total_bet,
      jsonb_agg(jsonb_build_object('selection',b.selection,'amount',b.amount) order by b.selection) bets
    from (
      select user_id,selection,sum(amount)::bigint amount from public.roulette_bets
      where round_id=v_round_id and status='placed' group by user_id,selection
    ) b join public.profiles p on p.id=b.user_id
    group by b.user_id,p.display_name,p.name,p.username,p.avatar_url,p.avatar
  ) q;
  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id',q.user_id,'name',q.name,'avatar',q.avatar,'total_win',q.total_win,'me',q.user_id=v_uid
  ) order by q.total_win desc,q.name),'[]'::jsonb) into v_leaderboard
  from (
    select b.user_id,
      coalesce(nullif(p.display_name,''),nullif(p.name,''),p.username,'عضو') name,
      coalesce(nullif(p.avatar_url,''),nullif(p.avatar,''),'') avatar,
      sum(b.payout)::bigint total_win
    from public.roulette_bets b join public.profiles p on p.id=b.user_id
    where b.status='won'
    group by b.user_id,p.display_name,p.name,p.username,p.avatar_url,p.avatar
    order by sum(b.payout) desc limit 20
  ) q;
  select jsonb_build_object('id',p.id,'name',coalesce(nullif(p.display_name,''),nullif(p.name,''),p.username,'عضو'),
    'avatar',coalesce(nullif(p.avatar_url,''),nullif(p.avatar,''),'')) into v_me
  from public.profiles p where p.id=v_uid;
  return v_state || jsonb_build_object('balance',v_balance,'players',v_players,'leaderboard',v_leaderboard,'me',coalesce(v_me,'{}'::jsonb));
end;
$function$;
revoke all on function public.roulette_get_room_state() from public, anon;
grant execute on function public.roulette_get_room_state() to authenticated;

-- Draw an unbiased cryptographic outcome only after bets close. Never pick an
-- outcome from the players' bets or the prize-pool balance.
create or replace function private.roulette_settle_due_rounds()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $function$
declare
  v_round public.roulette_rounds%rowtype;
  v_bet public.roulette_bets%rowtype;
  v_bytes bytea;
  v_raw bigint;
  v_roll integer;
  v_outcome text;
  v_payout bigint;
  v_total_payout bigint;
  v_total_bets bigint;
  v_house bigint;
  v_pool_contribution bigint;
  v_pool bigint;
  v_settings jsonb;
  v_multiplier integer;
  v_chance_seven integer;
  v_chance_melon integer;
  v_chance_grape integer;
  v_weight_seven integer;
  v_weight_melon integer;
  v_weight_grape integer;
begin
  select s.value into v_settings from public.app_settings s
  where s.key='roulette_game' or s.setting_key='roulette_game'
  order by s.updated_at desc limit 1;
  v_chance_seven:=greatest(0,least(100,coalesce(nullif(v_settings->>'chance_seven','')::integer,10)));
  v_chance_melon:=greatest(0,least(100,coalesce(nullif(v_settings->>'chance_melon','')::integer,45)));
  v_chance_grape:=greatest(0,least(100,coalesce(nullif(v_settings->>'chance_grape','')::integer,45)));
  if v_chance_seven+v_chance_melon+v_chance_grape<>100 then
    v_chance_seven:=10; v_chance_melon:=45; v_chance_grape:=45;
  end if;
  for v_round in
    select * from public.roulette_rounds where status='open' and locks_at<=clock_timestamp()
    order by locks_at,round_no for update skip locked
  loop
    update public.roulette_rounds set status='locked' where id=v_round.id;
    select coalesce(sum(amount),0)::bigint into v_total_bets from public.roulette_bets
    where round_id=v_round.id and status='placed';
    select prize_pool into v_pool from private.roulette_treasury where id=1 for update;
    v_pool:=coalesce(v_pool,0);
    loop
      v_bytes:=extensions.gen_random_bytes(4);
      v_raw:=get_byte(v_bytes,0)::bigint*16777216+get_byte(v_bytes,1)::bigint*65536+
        get_byte(v_bytes,2)::bigint*256+get_byte(v_bytes,3)::bigint;
      exit when v_raw<4294960000;
    end loop;
    v_roll:=(v_raw%10000)::integer;
    v_weight_seven:=v_chance_seven*100;
    v_weight_melon:=v_chance_melon*100;
    v_weight_grape:=v_chance_grape*100;
    if v_roll<v_weight_seven then v_outcome:='seven';
    elsif v_roll<v_weight_seven+v_weight_melon then v_outcome:='melon';
    else v_outcome:='grape'; end if;
    select coalesce(sum(amount),0)::bigint into v_payout from public.roulette_bets
    where round_id=v_round.id and status='placed' and selection=v_outcome;
    v_multiplier:=case
      when v_outcome='seven' then greatest(1,least(50,coalesce(nullif(v_settings->>'payout_seven','')::integer,8)))
      when v_outcome='melon' then greatest(1,least(50,coalesce(nullif(v_settings->>'payout_melon','')::integer,2)))
      else greatest(1,least(50,coalesce(nullif(v_settings->>'payout_grape','')::integer,2))) end;
    v_payout:=v_payout*v_multiplier;
    if v_payout>v_pool then raise exception 'PRIZE_POOL_UNDERFUNDED'; end if;
    v_total_payout:=0;
    for v_bet in select * from public.roulette_bets where round_id=v_round.id and status='placed' for update
    loop
      if v_bet.selection=v_outcome then
        v_multiplier:=case
          when v_outcome='seven' then greatest(1,least(50,coalesce(nullif(v_settings->>'payout_seven','')::integer,8)))
          when v_outcome='melon' then greatest(1,least(50,coalesce(nullif(v_settings->>'payout_melon','')::integer,2)))
          else greatest(1,least(50,coalesce(nullif(v_settings->>'payout_grape','')::integer,2))) end;
        v_payout:=v_bet.amount*v_multiplier;
        v_total_payout:=v_total_payout+v_payout;
        perform public.roulette_apply_wallet(v_bet.user_id,v_payout,v_bet.id::text||':win','roulette_win',
          jsonb_build_object('round_id',v_round.id,'bet_id',v_bet.id,'outcome',v_outcome,'multiplier',v_multiplier));
        update public.roulette_bets set status='won',payout=v_payout,settled_at=clock_timestamp() where id=v_bet.id;
      else
        update public.roulette_bets set status='lost',payout=0,settled_at=clock_timestamp() where id=v_bet.id;
      end if;
    end loop;
    select coalesce(sum(floor(amount*0.10)::bigint),0)::bigint,
      coalesce(sum(amount-floor(amount*0.10)::bigint),0)::bigint
    into v_house,v_pool_contribution from public.roulette_bets where round_id=v_round.id;
    update private.roulette_treasury set prize_pool=prize_pool-v_total_payout,
      total_paid=total_paid+v_total_payout,updated_at=clock_timestamp()
    where id=1 and prize_pool>=v_total_payout;
    if not found then raise exception 'PRIZE_POOL_UNDERFUNDED'; end if;
    insert into private.roulette_round_ledger(round_id,total_bets,house_profit,pool_contribution,payout_total,outcome)
    values(v_round.id,v_total_bets,v_house,v_pool_contribution,v_total_payout,v_outcome)
    on conflict(round_id) do nothing;
    update public.roulette_rounds set status='settled',outcome=v_outcome,settled_at=clock_timestamp() where id=v_round.id;
  end loop;
end;
$function$;

create or replace function public.farm_wheel_shared_state()
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private'
as $function$
declare
  actor uuid := auth.uid();
  clock_origin timestamptz;
  now_epoch numeric;
  v_round_no bigint;
  offset_seconds integer;
  phase_name text;
  phase_start integer;
  phase_end integer;
  outcome_value text;
  history_value jsonb;
  player_staked bigint := 0;
  player_won bigint := 0;
  player_best_win bigint := 0;
begin
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'AUTH_REQUIRED';
  end if;

  select epoch_started_at into clock_origin
  from private.farm_wheel_clock_state
  where singleton = true;

  if clock_origin is null then
    insert into private.farm_wheel_clock_state(singleton, epoch_started_at)
    values (true, clock_timestamp())
    on conflict (singleton) do nothing;
    select epoch_started_at into clock_origin
    from private.farm_wheel_clock_state
    where singleton = true;
  end if;

  now_epoch := greatest(0, extract(epoch from (clock_timestamp() - clock_origin)));
  v_round_no := floor(now_epoch / 27)::bigint + 1;
  offset_seconds := floor(now_epoch - ((v_round_no - 1) * 27))::integer;

  if offset_seconds < 4 then
    phase_name := 'preparing'; phase_start := 0; phase_end := 4;
  elsif offset_seconds < 19 then
    phase_name := 'betting'; phase_start := 4; phase_end := 19;
  elsif offset_seconds < 22 then
    phase_name := 'spinning'; phase_start := 19; phase_end := 22;
  else
    phase_name := 'result'; phase_start := 22; phase_end := 27;
  end if;

  if offset_seconds >= 19 then
    outcome_value := private.farm_wheel_shared_outcome(v_round_no, null);
  end if;

  select coalesce(jsonb_agg(x.outcome order by x.created_at desc), '[]'::jsonb)
  into history_value
  from (
    select r.outcome, r.created_at
    from private.farm_wheel_shared_rounds r
    order by r.created_at desc
    limit 8
  ) x;

  select coalesce(r.staked, 0), coalesce(r.payout, 0)
  into player_staked, player_won
  from public.farm_wheel_rounds r
  where r.user_id = actor
    and r.idempotency_key like v_round_no::text || ':%'
  order by r.created_at desc, r.id desc
  limit 1;

  select coalesce(max(r.payout), 0)
  into player_best_win
  from public.farm_wheel_rounds r
  where r.user_id = actor;

  return jsonb_build_object(
    'round', v_round_no,
    'phase', phase_name,
    'phase_started_at', clock_origin + make_interval(secs => ((v_round_no - 1) * 27 + phase_start)::integer),
    'seconds', greatest(0, phase_end - offset_seconds),
    'outcome', outcome_value,
    'history', history_value,
    'player_staked', player_staked,
    'player_won', player_won,
    'best_win', player_best_win
  );
end
$function$;

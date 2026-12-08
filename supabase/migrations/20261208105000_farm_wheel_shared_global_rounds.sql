
-- One absolute, server-clocked Farm Wheel round is shared by every authenticated player.
create table if not exists private.farm_wheel_shared_rounds (
  round_no bigint primary key,
  outcome text not null check (outcome in ('chicken','octopus','fish','meat','grapes','lettuce','corn','strawberry')),
  created_at timestamptz not null default clock_timestamp()
);
revoke all on private.farm_wheel_shared_rounds from public, anon, authenticated;

create or replace function private.farm_wheel_shared_outcome(p_round_no bigint, p_candidate text default null)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $function$
declare
  v_outcome text;
  cfg jsonb;
  ids text[] := array['chicken','octopus','fish','meat','grapes','lettuce','corn','strawberry'];
  weights integer[] := array[0,50,250,700,2250,2250,2250,2250];
  defaults integer[] := array[0,50,250,700,2250,2250,2250,2250];
  total_weight integer := 0;
  cursor_value integer := 0;
  roll integer;
  raw_value bigint;
  limit_value bigint;
  bytes_value bytea;
  i integer;
  v_now timestamptz := clock_timestamp();
  v_jackpot_scheduled_at timestamptz;
  v_jackpot_last_awarded_at timestamptz;
begin
  if p_round_no is null then raise exception 'INVALID_SHARED_ROUND'; end if;

  -- Preserve the existing globally scheduled x45 jackpot if the settlement RPC
  -- was the first caller to establish this round's outcome.
  if p_candidate = 'chicken' then
    v_outcome := 'chicken';
  else
    insert into private.farm_wheel_jackpot_state(singleton, scheduled_at, last_awarded_at)
    values (true, date_trunc('hour', v_now) + random() * interval '1 hour', null)
    on conflict (singleton) do nothing;

    select scheduled_at, last_awarded_at
    into v_jackpot_scheduled_at, v_jackpot_last_awarded_at
    from private.farm_wheel_jackpot_state
    where singleton = true
    for update;

    if v_jackpot_scheduled_at < date_trunc('hour', v_now) then
      v_jackpot_scheduled_at := date_trunc('hour', v_now) + random() * interval '1 hour';
      update private.farm_wheel_jackpot_state
      set scheduled_at = v_jackpot_scheduled_at
      where singleton = true;
    end if;

    if v_now >= v_jackpot_scheduled_at
       and (v_jackpot_last_awarded_at is null or v_now >= v_jackpot_last_awarded_at + interval '1 hour') then
      v_outcome := 'chicken';
      update private.farm_wheel_jackpot_state
      set last_awarded_at = v_now,
          scheduled_at = date_trunc('hour', v_now) + interval '1 hour' + random() * interval '1 hour'
      where singleton = true;
    else
      select value into cfg
      from public.app_settings
      where key = 'farm_wheel_game'
      order by updated_at desc
      limit 1;
      for i in 1..8 loop
        weights[i] := greatest(0, least(10000, coalesce((cfg->>('chance_' || ids[i]))::integer, defaults[i])));
      end loop;
      weights[1] := 0;
      for i in 1..8 loop total_weight := total_weight + weights[i]; end loop;
      if total_weight <= 0 then raise exception 'INVALID_GAME_WEIGHTS'; end if;
      limit_value := floor(4294967296::numeric / total_weight) * total_weight;
      loop
        bytes_value := extensions.gen_random_bytes(4);
        raw_value := get_byte(bytes_value,0)::bigint * 16777216
          + get_byte(bytes_value,1)::bigint * 65536
          + get_byte(bytes_value,2)::bigint * 256
          + get_byte(bytes_value,3)::bigint;
        exit when raw_value < limit_value;
      end loop;
      roll := (raw_value % total_weight)::integer;
      for i in 1..8 loop
        cursor_value := cursor_value + weights[i];
        if roll < cursor_value then v_outcome := ids[i]; exit; end if;
      end loop;
    end if;
  end if;

  -- The primary key makes simultaneous clients converge on the first result.
  insert into private.farm_wheel_shared_rounds(round_no, outcome)
  values (p_round_no, v_outcome)
  on conflict (round_no) do nothing;

  select outcome into v_outcome
  from private.farm_wheel_shared_rounds
  where round_no = p_round_no;
  return v_outcome;
end
$function$;

revoke all on function private.farm_wheel_shared_outcome(bigint,text) from public, anon, authenticated;

-- Tie each player's settlement to the same server round id, not to a per-device clock.
do $migration$
declare
  v_definition text;
  v_old_call text := 'private.farm_wheel_shared_outcome(floor(extract(epoch from v_now) / 27)::bigint, outcome)';
  v_new_call text := $expr$private.farm_wheel_shared_outcome(case when split_part(p_idempotency_key, ':', 1) ~ '^[0-9]+$' then split_part(p_idempotency_key, ':', 1)::bigint else floor(extract(epoch from v_now) / 27)::bigint end, outcome)$expr$;
begin
  v_definition := pg_get_functiondef('private.farm_wheel_play_round_core(jsonb,text)'::regprocedure);
  if position('private.farm_wheel_shared_outcome(' in v_definition) = 0 then
    v_definition := replace(
      v_definition,
      '  mult := greatest(',
      '  outcome := ' || v_new_call || ';' || chr(10) || '  mult := greatest('
    );
  elsif position(v_old_call in v_definition) > 0 then
    v_definition := replace(v_definition, v_old_call, v_new_call);
  end if;
  execute v_definition;
end
$migration$;

create or replace function public.farm_wheel_shared_state()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  actor uuid := auth.uid();
  now_epoch numeric;
  v_round_no bigint;
  offset_seconds integer;
  phase_name text;
  phase_start integer;
  phase_end integer;
  outcome_value text;
  history_value jsonb;
begin
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'AUTH_REQUIRED';
  end if;

  now_epoch := extract(epoch from clock_timestamp());
  v_round_no := floor(now_epoch / 27)::bigint;
  offset_seconds := floor(now_epoch - v_round_no * 27)::integer;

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

  select coalesce(jsonb_agg(x.outcome order by x.round_no desc), '[]'::jsonb)
  into history_value
  from (
    select r.round_no, r.outcome
    from private.farm_wheel_shared_rounds r
    where r.round_no <= v_round_no
    order by r.round_no desc
    limit 8
  ) x;

  return jsonb_build_object(
    'round', v_round_no,
    'phase', phase_name,
    'phase_started_at', to_timestamp(v_round_no * 27 + phase_start),
    'seconds', greatest(0, phase_end - offset_seconds),
    'outcome', outcome_value,
    'history', history_value
  );
end
$function$;

revoke all on function public.farm_wheel_shared_state() from public, anon;
grant execute on function public.farm_wheel_shared_state() to authenticated;

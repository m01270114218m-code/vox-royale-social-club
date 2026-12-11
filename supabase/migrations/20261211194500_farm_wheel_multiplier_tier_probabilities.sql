-- Align Farm Wheel odds with the displayed multiplier tiers.
-- x5: 75%, x10: 20%, x25: 4%, x45: 1%.
update public.app_settings
set value = value || jsonb_build_object(
  'chance_chicken', 100,
  'chance_octopus', 400,
  'chance_fish', 1500,
  'chance_meat', 2000,
  'chance_grapes', 1500,
  'chance_lettuce', 1500,
  'chance_corn', 1500,
  'chance_strawberry', 1500,
  'mult_fish', 5
),
updated_at = clock_timestamp()
where key = 'farm_wheel_game';

create or replace function private.farm_wheel_shared_outcome(p_round_no bigint, p_candidate text default null)
returns text
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private', 'extensions'
as $function$
declare
  v_outcome text;
  cfg jsonb;
  ids text[] := array['chicken','octopus','fish','meat','grapes','lettuce','corn','strawberry'];
  defaults integer[] := array[100,400,1500,2000,1500,1500,1500,1500];
  weights integer[] := array[100,400,1500,2000,1500,1500,1500,1500];
  total_weight integer := 0;
  cursor_value integer := 0;
  roll integer;
  raw_value bigint;
  limit_value bigint;
  bytes_value bytea;
  i integer;
begin
  if p_round_no is null then raise exception 'INVALID_SHARED_ROUND'; end if;

  select value into cfg
  from public.app_settings
  where key = 'farm_wheel_game'
  order by updated_at desc
  limit 1;

  for i in 1..8 loop
    weights[i] := greatest(0, least(10000, coalesce((cfg->>('chance_' || ids[i]))::integer, defaults[i])));
    total_weight := total_weight + weights[i];
  end loop;

  if total_weight <= 0 then raise exception 'INVALID_GAME_WEIGHTS'; end if;

  -- Secure weighted draw with rejection sampling to avoid modulo bias.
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

  insert into private.farm_wheel_shared_rounds(round_no, outcome)
  values (p_round_no, v_outcome)
  on conflict (round_no) do nothing;

  select outcome into v_outcome
  from private.farm_wheel_shared_rounds
  where round_no = p_round_no;

  return v_outcome;
end
$function$;

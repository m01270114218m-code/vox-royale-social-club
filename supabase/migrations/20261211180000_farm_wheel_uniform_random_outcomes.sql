-- Make every Farm Wheel result equally likely, selected once on the server
-- and shared by all players in the same global round.
create or replace function private.farm_wheel_shared_outcome(p_round_no bigint, p_candidate text default null)
returns text
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private', 'extensions'
as $function$
declare
  ids text[] := array['chicken','octopus','fish','meat','grapes','lettuce','corn','strawberry'];
  bytes_value bytea;
  raw_value bigint;
  selected_index integer;
  selected_outcome text;
begin
  if p_round_no is null then
    raise exception 'INVALID_SHARED_ROUND';
  end if;

  -- 2^32 is exactly divisible by 8, so modulo 8 has no distribution bias.
  bytes_value := extensions.gen_random_bytes(4);
  raw_value := get_byte(bytes_value,0)::bigint * 16777216
    + get_byte(bytes_value,1)::bigint * 65536
    + get_byte(bytes_value,2)::bigint * 256
    + get_byte(bytes_value,3)::bigint;
  selected_index := (raw_value % 8)::integer + 1;
  selected_outcome := ids[selected_index];

  insert into private.farm_wheel_shared_rounds(round_no, outcome)
  values (p_round_no, selected_outcome)
  on conflict (round_no) do nothing;

  select outcome into selected_outcome
  from private.farm_wheel_shared_rounds
  where round_no = p_round_no;

  return selected_outcome;
end
$function$;

-- Keep the admin-visible chance values aligned with the equal 1-in-8 draw.
update public.app_settings
set value = coalesce(value, '{}'::jsonb) || jsonb_build_object(
  'chance_chicken', 1250,
  'chance_octopus', 1250,
  'chance_fish', 1250,
  'chance_meat', 1250,
  'chance_grapes', 1250,
  'chance_lettuce', 1250,
  'chance_corn', 1250,
  'chance_strawberry', 1250
),
updated_at = clock_timestamp()
where key = 'farm_wheel_game';

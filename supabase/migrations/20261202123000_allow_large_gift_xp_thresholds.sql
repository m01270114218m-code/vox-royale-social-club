-- Keep gift XP thresholds and accumulated XP arbitrary-precision.
-- The admin UI stores xp_per_level as a decimal string so JavaScript Number
-- precision cannot truncate large values.

alter table public.profiles
  alter column gift_xp type numeric using gift_xp::numeric;

create or replace function public.apply_gift_xp_level()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  step numeric := 10000;
  max_level integer := 100;
  gained numeric := greatest(0, coalesce(new.total_price, 0)::numeric);
  cfg jsonb;
  raw_step text;
begin
  select coalesce(s.value, '{}'::jsonb)
    into cfg
  from public.app_settings s
  where s.key = 'gift_level_system'
  limit 1;

  raw_step := nullif(trim(cfg->>'xp_per_level'), '');

  if raw_step is not null
     and raw_step ~ '^[0-9]+$'
     and raw_step::numeric > 0 then
    step := raw_step::numeric;
  end if;

  max_level := greatest(
    1,
    least(100, coalesce((cfg->>'max_level')::integer, 100))
  );

  update public.profiles p
  set gift_xp = coalesce(p.gift_xp, 0)::numeric + gained,
      level = greatest(
        1,
        least(
          max_level,
          (
            1 + floor((coalesce(p.gift_xp, 0)::numeric + gained) / step)
          )::numeric
        )::integer
      ),
      updated_at = now()
  where p.id in (new.sender_id, new.receiver_id);

  return new;
end;
$function$;

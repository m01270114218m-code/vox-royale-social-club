-- Keep the new VIP catalog limited to six tiers and enforce the advertised tier protections server-side.
do $$
declare v text;
begin
  select pg_get_functiondef('public.purchase_vip(integer)'::regprocedure) into v;
  if position('p_level>12' in v) > 0 then
    execute replace(v, 'p_level>12', 'p_level>6');
  end if;

  select pg_get_functiondef('private.assign_unique_vip_special_id()'::regprocedure) into v;
  if position('new.vip > 12' in v) > 0 then
    execute replace(v, 'new.vip > 12', 'new.vip > 6');
  end if;
end $$;

update public.app_settings
set value = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(
          jsonb_set(value, '{tiers,4,protect_mute}', 'true'::jsonb, true),
          '{tiers,4,protect_down}', 'true'::jsonb, true
        ),
        '{tiers,5,protect_mute}', 'true'::jsonb, true
      ),
      '{tiers,5,protect_down}', 'true'::jsonb, true
    ),
    '{tiers,6,protect_mute}', 'true'::jsonb, true
  ),
  '{tiers,6,protect_down}', 'true'::jsonb, true
)
where key = 'vip_tiers';

update public.app_catalog
set enabled = false
where kind = 'vip' and rank > 6 and enabled = true;

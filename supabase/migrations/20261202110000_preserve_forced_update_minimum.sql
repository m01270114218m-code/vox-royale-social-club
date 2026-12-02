-- Keep the forced-update policy on the current app release instead of
-- allowing an old default of 2 to come back.
insert into public.app_settings(key, setting_key, value)
values (
  'update',
  'update',
  jsonb_build_object(
    'forced', true,
    'minimum', '3.0.4',
    'url', ''
  )
)
on conflict (key) do update
set setting_key = 'update',
    value = public.app_settings.value
      || jsonb_build_object('forced', true, 'minimum', '3.0.4');

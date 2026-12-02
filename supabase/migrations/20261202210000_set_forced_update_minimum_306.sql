-- Require all app versions below 3.0.6 to update before entering the app.
update public.app_settings
set value = coalesce(value, '{}'::jsonb)
  || jsonb_build_object('forced', true, 'minimum', '3.0.6')
where key = 'update';

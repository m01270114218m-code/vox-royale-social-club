-- Protect stealth quota metadata from direct user_settings writes; only the
-- server-side start/stop/activity functions may change these fields.
create or replace function private.guard_stealth_session_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare authorized boolean := coalesce(current_setting('app.stealth_session_authorized', true), '') = 'on';
begin
  if authorized then return new; end if;
  if tg_op = 'INSERT' then
    if coalesce((new.settings->>'stealth_session')::boolean, false)
       or nullif(new.settings->>'stealth_session_until','') is not null
       or nullif(new.settings->>'stealth_session_day','') is not null
       or nullif(new.settings->>'stealth_session_uses','') is not null then
      raise exception 'يجب تفعيل الجلسة الغامضة من خلال الإجراء المعتمد';
    end if;
  else
    if new.settings->'stealth_session' is distinct from old.settings->'stealth_session'
       or new.settings->'stealth_session_until' is distinct from old.settings->'stealth_session_until'
       or new.settings->'stealth_session_day' is distinct from old.settings->'stealth_session_day'
       or new.settings->'stealth_session_uses' is distinct from old.settings->'stealth_session_uses' then
      raise exception 'لا يمكن تعديل مدة أو فرص الجلسة الغامضة يدويًا';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_stealth_session_settings() from public, anon, authenticated;

create or replace function private.end_stealth_for_activity(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.stealth_session_authorized', 'on', true);
  update public.user_settings
  set settings = jsonb_set(
    jsonb_set(coalesce(settings, '{}'::jsonb), '{stealth_session}', 'false'::jsonb, true),
    '{stealth_session_until}', 'null'::jsonb, true
  ), updated_at = now()
  where user_id = p_user_id;
end;
$$;
revoke all on function private.end_stealth_for_activity(uuid) from public, anon, authenticated;

create or replace function public.start_stealth_session()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  vip_level integer;
  vip_expiry timestamptz;
  root jsonb;
  tier jsonb;
  duration_minutes integer;
  daily_limit integer;
  row_settings jsonb;
  day_key text := to_char(now() at time zone 'utc', 'YYYY-MM-DD');
  used_today integer;
  expires_at timestamptz;
begin
  if actor is null then raise exception 'سجّل الدخول أولاً'; end if;
  select p.vip, p.vip_until into vip_level, vip_expiry from public.profiles p where p.id = actor;
  if coalesce(vip_level, 0) < 1 or vip_expiry is null or vip_expiry <= now()
     or not public.vip_has_privilege(actor, 'stealth') then
    raise exception 'ميزة الجلسة الغامضة غير مفعّلة لعضويتك الحالية';
  end if;

  select s.value into root from public.app_settings s where s.key = 'vip_tiers';
  tier := coalesce(root->'tiers'->(vip_level::text), '{}'::jsonb);
  duration_minutes := greatest(1, least(1440, coalesce(nullif(tier->>'stealth_duration_minutes','')::integer, 60)));
  daily_limit := greatest(1, least(100, coalesce(nullif(tier->>'stealth_daily_limit','')::integer, 1)));

  insert into public.user_settings(user_id, settings, updated_at)
  values(actor, '{}'::jsonb, now())
  on conflict(user_id) do nothing;

  select coalesce(us.settings, '{}'::jsonb) into row_settings
  from public.user_settings us where us.user_id = actor for update;

  if coalesce((row_settings->>'stealth_session')::boolean, false)
     and nullif(row_settings->>'stealth_session_until','') is not null
     and (row_settings->>'stealth_session_until')::timestamptz > now() then
    return jsonb_build_object(
      'ok', true,
      'expires_at', row_settings->>'stealth_session_until',
      'duration_minutes', duration_minutes,
      'used_today', case when row_settings->>'stealth_session_day'=day_key then coalesce((row_settings->>'stealth_session_uses')::integer,0) else 0 end,
      'daily_limit', daily_limit
    );
  end if;

  used_today := case when row_settings->>'stealth_session_day'=day_key
    then greatest(0, coalesce(nullif(row_settings->>'stealth_session_uses','')::integer,0))
    else 0 end;
  if used_today >= daily_limit then raise exception 'استنفدت فرص الجلسة الغامضة لهذا اليوم'; end if;

  used_today := used_today + 1;
  expires_at := now() + make_interval(mins => duration_minutes);
  row_settings := jsonb_set(coalesce(row_settings,'{}'::jsonb), '{stealth_session}', 'true'::jsonb, true);
  row_settings := jsonb_set(row_settings, '{stealth_session_until}', to_jsonb(expires_at), true);
  row_settings := jsonb_set(row_settings, '{stealth_session_day}', to_jsonb(day_key), true);
  row_settings := jsonb_set(row_settings, '{stealth_session_uses}', to_jsonb(used_today), true);
  perform set_config('app.stealth_session_authorized', 'on', true);
  update public.user_settings set settings=row_settings, updated_at=now() where user_id=actor;

  return jsonb_build_object('ok',true,'expires_at',expires_at,'duration_minutes',duration_minutes,'used_today',used_today,'daily_limit',daily_limit);
end;
$$;
revoke all on function public.start_stealth_session() from public, anon;
grant execute on function public.start_stealth_session() to authenticated;

drop trigger if exists guard_stealth_session_settings on public.user_settings;
create trigger guard_stealth_session_settings
before insert or update of settings on public.user_settings
for each row execute function private.guard_stealth_session_settings();

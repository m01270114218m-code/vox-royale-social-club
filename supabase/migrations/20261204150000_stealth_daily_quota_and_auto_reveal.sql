-- Enforce a server-side daily quota for stealth sessions and end stealth on visible room activity.
create or replace function private.end_stealth_for_activity(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.user_settings
  set settings = jsonb_set(
    jsonb_set(coalesce(settings, '{}'::jsonb), '{stealth_session}', 'false'::jsonb, true),
    '{stealth_session_until}', 'null'::jsonb, true
  ), updated_at = now()
  where user_id = p_user_id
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
  update public.user_settings set settings=row_settings, updated_at=now() where user_id=actor;

  return jsonb_build_object('ok',true,'expires_at',expires_at,'duration_minutes',duration_minutes,'used_today',used_today,'daily_limit',daily_limit);
end;
$$;
revoke all on function public.start_stealth_session() from public, anon;
grant execute on function public.start_stealth_session() to authenticated;

create or replace function public.stop_stealth_session()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'سجّل الدخول أولاً'; end if;
  perform private.end_stealth_for_activity(actor);
  return jsonb_build_object('ok',true,'stealth_session',false);
end;
$$;
revoke all on function public.stop_stealth_session() from public, anon;
grant execute on function public.stop_stealth_session() to authenticated;

-- Admins of the application can inspect stealth users; room owners/moderators cannot.
drop policy if exists "Room members can view active room roster" on public.room_members;
create policy "Room members can view active room roster" on public.room_members for select to authenticated
using (private.is_member_of_room(room_id) and (user_id=auth.uid() or is_app_admin() or not private.is_user_stealth(user_id)));
drop policy if exists room_members_visible_in_accessible_rooms on public.room_members;
create policy room_members_visible_in_accessible_rooms on public.room_members for select to authenticated
using (private.can_access_room(room_id) and (user_id=auth.uid() or is_app_admin() or not private.is_user_stealth(user_id)));
drop policy if exists room_seats_read on public.room_seats;
create policy room_seats_read on public.room_seats for select to authenticated
using (user_id is null or user_id=auth.uid() or is_app_admin() or not private.is_user_stealth(user_id));
drop policy if exists messages_visible_in_accessible_rooms on public.chat_messages;
create policy messages_visible_in_accessible_rooms on public.chat_messages for select to authenticated
using (private.can_access_room(room_id) and (sender_id=auth.uid() or is_app_admin() or not private.is_user_stealth(sender_id)));
drop policy if exists authenticated_read_global_gift_events on public.room_gift_events;
create policy authenticated_read_global_gift_events on public.room_gift_events for select to authenticated
using (sender_id=auth.uid() or is_app_admin() or not private.is_user_stealth(sender_id));

-- Writing a room message or sending a room gift ends stealth before the event is stored.
create or replace function private.reject_room_message_from_stealth()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.is_user_stealth(new.sender_id) then perform private.end_stealth_for_activity(new.sender_id); end if;
  return new;
end;
$$;
create or replace function private.reject_room_gift_from_stealth()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.is_user_stealth(new.sender_id) then perform private.end_stealth_for_activity(new.sender_id); end if;
  return new;
end;
$$;

-- Climbing onto a microphone automatically reveals the user and allows the seat assignment.
create or replace function private.prevent_stealth_room_seat()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is not null and private.is_user_stealth(new.user_id) then
    perform private.end_stealth_for_activity(new.user_id);
  end if;
  return new;
end;
$$;

create or replace function public.set_room_seat_mic(p_room_id uuid,p_enabled boolean)
returns jsonb language plpgsql set search_path = '' as $function$
declare actor uuid:=auth.uid(); result_row public.room_seats;
begin
  if actor is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_enabled and private.is_user_stealth(actor) then perform private.end_stealth_for_activity(actor); end if;
  if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=actor) then raise exception 'يجب أن تكون داخل الغرفة'; end if;
  update public.room_seats set mic_enabled=p_enabled,updated_at=now() where room_id=p_room_id and user_id=actor and seat_status='occupied' returning * into result_row;
  if result_row.id is null then
    if p_enabled and exists(select 1 from public.room_seats where room_id=p_room_id and user_id=actor and seat_status='muted') then raise exception 'المايك مكتوم من مشرف الغرفة'; end if;
    raise exception 'اصعد على مقعد أولاً لتشغيل المايك';
  end if;
  return to_jsonb(result_row);
end;
$function$;

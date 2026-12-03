create or replace function private.is_user_stealth(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_settings us
    where us.user_id=p_user_id
      and coalesce((us.settings->>'stealth_session')::boolean,false)
      and (nullif(us.settings->>'stealth_session_until','') is null or (us.settings->>'stealth_session_until')::timestamptz>now())
      and public.vip_has_privilege(p_user_id,'stealth')
  )
$$;
revoke all on function private.is_user_stealth(uuid) from public,anon;
grant execute on function private.is_user_stealth(uuid) to authenticated;

drop policy if exists "Room members can view active room roster" on public.room_members;
create policy "Room members can view active room roster" on public.room_members for select to authenticated
using (private.is_member_of_room(room_id) and (user_id=auth.uid() or not private.is_user_stealth(user_id)));
drop policy if exists room_members_visible_in_accessible_rooms on public.room_members;
create policy room_members_visible_in_accessible_rooms on public.room_members for select to authenticated
using (private.can_access_room(room_id) and (user_id=auth.uid() or not private.is_user_stealth(user_id)));

drop policy if exists room_seats_read on public.room_seats;
create policy room_seats_read on public.room_seats for select to authenticated
using (user_id is null or user_id=auth.uid() or not private.is_user_stealth(user_id));
drop policy if exists room_seats_admin_manage on public.room_seats;
create policy room_seats_admin_insert on public.room_seats for insert to authenticated with check (is_app_admin());
create policy room_seats_admin_update on public.room_seats for update to authenticated using (is_app_admin()) with check (is_app_admin());
create policy room_seats_admin_delete on public.room_seats for delete to authenticated using (is_app_admin());

create or replace function private.clear_room_seat_when_stealth_enabled()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.is_user_stealth(new.user_id) then
    update public.room_seats set user_id=null,seat_status='available',mic_enabled=false,updated_at=now() where user_id=new.user_id;
  end if;
  return new;
end;
$$;
revoke all on function private.clear_room_seat_when_stealth_enabled() from public,anon,authenticated;
drop trigger if exists clear_room_seat_when_stealth_enabled on public.user_settings;
create trigger clear_room_seat_when_stealth_enabled after insert or update of settings on public.user_settings
for each row execute function private.clear_room_seat_when_stealth_enabled();

create or replace function private.reject_room_message_from_stealth()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.is_user_stealth(new.sender_id) then raise exception 'أوقف الجلسة الغامضة قبل إرسال رسالة داخل الغرفة'; end if;
  return new;
end;
$$;
revoke all on function private.reject_room_message_from_stealth() from public,anon,authenticated;
drop trigger if exists reject_room_message_from_stealth on public.chat_messages;
create trigger reject_room_message_from_stealth before insert on public.chat_messages for each row execute function private.reject_room_message_from_stealth();

create or replace function private.reject_room_gift_from_stealth()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.is_user_stealth(new.sender_id) then raise exception 'أوقف الجلسة الغامضة قبل إرسال هدية داخل الغرفة'; end if;
  return new;
end;
$$;
revoke all on function private.reject_room_gift_from_stealth() from public,anon,authenticated;
drop trigger if exists reject_room_gift_from_stealth on public.room_gift_events;
create trigger reject_room_gift_from_stealth before insert on public.room_gift_events for each row execute function private.reject_room_gift_from_stealth();

create or replace function public.set_room_seat_mic(p_room_id uuid,p_enabled boolean)
returns jsonb language plpgsql set search_path = '' as $function$
declare actor uuid:=auth.uid(); result_row public.room_seats;
begin
  if actor is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_enabled and private.is_user_stealth(actor) then raise exception 'أوقف الجلسة الغامضة قبل تشغيل المايك'; end if;
  if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=actor) then raise exception 'يجب أن تكون داخل الغرفة'; end if;
  update public.room_seats set mic_enabled=p_enabled,updated_at=now() where room_id=p_room_id and user_id=actor and seat_status='occupied' returning * into result_row;
  if result_row.id is null then
    if p_enabled and exists(select 1 from public.room_seats where room_id=p_room_id and user_id=actor and seat_status='muted') then raise exception 'المايك مكتوم من مشرف الغرفة'; end if;
    raise exception 'اصعد على مقعد أولاً لتشغيل المايك';
  end if;
  return to_jsonb(result_row);
end;
$function$;
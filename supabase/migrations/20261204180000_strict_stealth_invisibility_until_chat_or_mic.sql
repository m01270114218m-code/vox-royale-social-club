-- Strict stealth visibility: only a room message or enabling the microphone reveals the user.
create or replace function private.prevent_stealth_room_seat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Seat assignment is private to the stealth user until their mic is enabled.
  return new;
end;
$$;

create or replace function private.reject_room_gift_from_stealth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_user_stealth(new.sender_id) then
    raise exception 'لا يمكن إرسال هدية أثناء تفعيل الجلسة الغامضة';
  end if;
  return new;
end;
$$;

-- Do not let application administrators, room owners, or moderators bypass stealth hiding.
drop policy if exists "Room members can view active room roster" on public.room_members;
create policy "Room members can view active room roster"
on public.room_members for select to authenticated
using (
  private.is_member_of_room(room_id)
  and (user_id = auth.uid() or not private.is_user_stealth(user_id))
);

drop policy if exists room_members_visible_in_accessible_rooms on public.room_members;
create policy room_members_visible_in_accessible_rooms
on public.room_members for select to authenticated
using (
  private.can_access_room(room_id)
  and (user_id = auth.uid() or not private.is_user_stealth(user_id))
);

drop policy if exists room_seats_read on public.room_seats;
create policy room_seats_read on public.room_seats for select to authenticated
using (
  user_id is null
  or user_id = auth.uid()
  or not private.is_user_stealth(user_id)
);

drop policy if exists messages_visible_in_accessible_rooms on public.chat_messages;
create policy messages_visible_in_accessible_rooms on public.chat_messages for select to authenticated
using (
  private.can_access_room(room_id)
  and (sender_id = auth.uid() or not private.is_user_stealth(sender_id))
);

drop policy if exists authenticated_read_global_gift_events on public.room_gift_events;
create policy authenticated_read_global_gift_events on public.room_gift_events for select to authenticated
using (sender_id = auth.uid() or not private.is_user_stealth(sender_id));

-- Keep admin access to ordinary room rosters, but never return a stealth user.
create or replace function public.get_room_gift_recipient_ids(p_room_id uuid)
returns table(user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select rm.user_id
  from public.room_members rm
  where rm.room_id = p_room_id
    and rm.last_seen_at > now() - interval '3 minutes'
    and auth.uid() is not null
    and (
      public.is_app_admin()
      or exists (
        select 1 from public.room_members me
        where me.room_id = p_room_id
          and me.user_id = auth.uid()
          and me.last_seen_at > now() - interval '3 minutes'
      )
    )
    and (rm.user_id = auth.uid() or not private.is_user_stealth(rm.user_id))
  order by rm.joined_at asc;
$$;
revoke all on function public.get_room_gift_recipient_ids(uuid) from public, anon;
grant execute on function public.get_room_gift_recipient_ids(uuid) to authenticated;

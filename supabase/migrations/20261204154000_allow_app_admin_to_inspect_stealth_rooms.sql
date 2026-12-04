-- Application administrators can inspect a room without joining it; room moderators
-- and ordinary members still cannot see stealth accounts.
drop policy if exists "Room members can view active room roster" on public.room_members;
create policy "Room members can view active room roster" on public.room_members for select to authenticated
using (is_app_admin() or (private.is_member_of_room(room_id) and (user_id=auth.uid() or not private.is_user_stealth(user_id))));
drop policy if exists room_members_visible_in_accessible_rooms on public.room_members;
create policy room_members_visible_in_accessible_rooms on public.room_members for select to authenticated
using (is_app_admin() or (private.can_access_room(room_id) and (user_id=auth.uid() or not private.is_user_stealth(user_id))));

drop policy if exists messages_visible_in_accessible_rooms on public.chat_messages;
create policy messages_visible_in_accessible_rooms on public.chat_messages for select to authenticated
using (is_app_admin() or (private.can_access_room(room_id) and (sender_id=auth.uid() or not private.is_user_stealth(sender_id))));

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
    and (rm.user_id = auth.uid() or public.is_app_admin() or not private.is_user_stealth(rm.user_id))
  order by rm.joined_at asc;
$$;
revoke all on function public.get_room_gift_recipient_ids(uuid) from public, anon;
grant execute on function public.get_room_gift_recipient_ids(uuid) to authenticated;

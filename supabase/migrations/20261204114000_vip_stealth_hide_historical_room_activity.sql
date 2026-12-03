drop policy if exists messages_visible_in_accessible_rooms on public.chat_messages;
create policy messages_visible_in_accessible_rooms on public.chat_messages for select to authenticated
using (private.can_access_room(room_id) and (sender_id=auth.uid() or not private.is_user_stealth(sender_id)));
drop policy if exists authenticated_read_global_gift_events on public.room_gift_events;
create policy authenticated_read_global_gift_events on public.room_gift_events for select to authenticated
using (sender_id=auth.uid() or not private.is_user_stealth(sender_id));
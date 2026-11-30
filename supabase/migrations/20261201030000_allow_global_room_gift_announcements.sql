-- Gift announcements are visible across rooms. The payload contains only
-- the public in-app gift event metadata needed for room-wide banners.
drop policy if exists room_members_read_gift_events on public.room_gift_events;
create policy authenticated_read_global_gift_events
on public.room_gift_events
for select
to authenticated
using (true);

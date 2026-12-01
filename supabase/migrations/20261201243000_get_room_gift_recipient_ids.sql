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
    and exists (
      select 1
      from public.room_members me
      where me.room_id = p_room_id
        and me.user_id = auth.uid()
        and me.last_seen_at > now() - interval '3 minutes'
    )
  order by rm.joined_at asc;
$$;

revoke all on function public.get_room_gift_recipient_ids(uuid) from public, anon;
grant execute on function public.get_room_gift_recipient_ids(uuid) to authenticated;

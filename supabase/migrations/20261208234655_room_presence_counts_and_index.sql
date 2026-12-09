-- Keep the room list's online count consistent with the three-minute room presence lease.
-- Aggregate on the database so clients do not download thousands of membership rows.
create index if not exists room_members_room_last_seen_idx
  on public.room_members (room_id, last_seen_at desc);

create or replace function public.get_room_member_counts(p_room_ids uuid[])
returns table(room_id uuid, online_count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select requested.room_id, count(m.user_id)::bigint as online_count
  from pg_catalog.unnest(coalesce(p_room_ids, array[]::uuid[])) as requested(room_id)
  join public.rooms r on r.id = requested.room_id
  left join public.room_members m
    on m.room_id = requested.room_id
   and m.last_seen_at > now() - interval '3 minutes'
  where auth.uid() is not null
  group by requested.room_id;
$$;

revoke all on function public.get_room_member_counts(uuid[]) from public, anon;
grant execute on function public.get_room_member_counts(uuid[]) to authenticated;

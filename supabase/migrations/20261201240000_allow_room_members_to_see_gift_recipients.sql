create schema if not exists private;

create or replace function private.is_member_of_room(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and exists (
       select 1 from public.room_members rm
       where rm.room_id = p_room_id
         and rm.user_id = auth.uid()
         and rm.last_seen_at > now() - interval '3 minutes'
     );
$$;
revoke all on function private.is_member_of_room(uuid) from public, anon;
grant execute on function private.is_member_of_room(uuid) to authenticated;

drop policy if exists "Room members can view active room roster" on public.room_members;
create policy "Room members can view active room roster"
on public.room_members for select to authenticated
using (private.is_member_of_room(room_id));

drop policy if exists "Room members can view profiles in their rooms" on public.profiles;
create policy "Room members can view profiles in their rooms"
on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or exists (
    select 1 from public.room_members rm
    where rm.user_id = profiles.id
      and private.is_member_of_room(rm.room_id)
  )
);

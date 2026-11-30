-- Room presence expires after three minutes; room kicks persist until explicitly lifted.
create table if not exists public.room_bans (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  banned_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
alter table public.room_bans enable row level security;

create or replace function public.moderate_room_ban(p_room_id uuid, p_user_id uuid, p_banned boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  owner_id uuid;
begin
  if actor is null or p_user_id is null or actor = p_user_id then
    raise exception 'طلب غير صالح';
  end if;
  select r.owner_id into owner_id from public.rooms r where r.id = p_room_id;
  if owner_id is null then raise exception 'الغرفة غير موجودة'; end if;
  if actor <> owner_id
     and not public.has_role('admin')
     and not exists (
       select 1 from public.room_members m
       where m.room_id = p_room_id and m.user_id = actor
         and m.role::text in ('admin','moderator','owner')
     ) then
    raise exception 'ليس لديك صلاحية إدارة أعضاء الغرفة';
  end if;

  if p_banned then
    insert into public.room_bans(room_id,user_id,banned_by)
    values(p_room_id,p_user_id,actor)
    on conflict(room_id,user_id) do update set banned_by=excluded.banned_by, created_at=now();
    update public.room_seats set user_id=null, seat_status='available', updated_at=now()
      where room_id=p_room_id and user_id=p_user_id;
    delete from public.room_members where room_id=p_room_id and user_id=p_user_id;
  else
    delete from public.room_bans where room_id=p_room_id and user_id=p_user_id;
  end if;
  return true;
end;
$$;

create or replace function public.cleanup_stale_room_members(p_room_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare removed integer;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  update public.room_seats s
    set user_id=null, seat_status='available', updated_at=now()
    where s.room_id=p_room_id and s.user_id in (
      select m.user_id from public.room_members m
      where m.room_id=p_room_id and m.last_seen_at < now() - interval '3 minutes'
    );
  delete from public.room_members
    where room_id=p_room_id and last_seen_at < now() - interval '3 minutes';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

create or replace function public.join_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  existing_seen timestamptz;
begin
  if actor is null then raise exception 'سجّل الدخول أولاً'; end if;
  if exists(select 1 from public.profiles where id=actor and banned) then
    raise exception 'الحساب محظور';
  end if;
  if exists(select 1 from public.room_bans b where b.room_id=p_room_id and b.user_id=actor) then
    raise exception 'تم طردك من هذه الغرفة؛ اطلب من المالك فك الطرد';
  end if;
  if not private.can_join_room(p_room_id) then
    raise exception 'لا يمكن دخول هذه الغرفة';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  update public.room_seats set user_id=null, seat_status='available', updated_at=now()
    where user_id=actor and room_id <> p_room_id;
  delete from public.room_members where user_id=actor and room_id <> p_room_id;
  select last_seen_at into existing_seen from public.room_members
    where room_id=p_room_id and user_id=actor for update;
  if found and existing_seen > now() - interval '60 seconds' then
    return jsonb_build_object('ok',true,'switched',true);
  end if;
  update public.room_seats set user_id=null, seat_status='available', updated_at=now()
    where room_id=p_room_id and user_id=actor;
  insert into public.room_members(room_id,user_id,role,joined_at,last_seen_at)
    values(p_room_id,actor,'member',now(),now())
    on conflict(room_id,user_id) do update set joined_at=excluded.joined_at,last_seen_at=excluded.last_seen_at;
  return jsonb_build_object('ok',true);
end;
$$;

revoke all on function public.moderate_room_ban(uuid,uuid,boolean) from public, anon;
revoke all on function public.cleanup_stale_room_members(uuid) from public, anon;
grant execute on function public.moderate_room_ban(uuid,uuid,boolean) to authenticated;
grant execute on function public.cleanup_stale_room_members(uuid) to authenticated;
grant execute on function public.join_room(uuid) to authenticated;

create or replace function public.list_room_bans(p_room_id uuid)
returns table(user_id uuid, created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := auth.uid(); owner_id uuid;
begin
  select r.owner_id into owner_id from public.rooms r where r.id=p_room_id;
  if actor is null or (actor <> owner_id and not public.has_role('admin')
     and not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=actor and m.role::text in ('admin','moderator','owner'))) then
    raise exception 'ليس لديك صلاحية عرض قائمة المطرودين';
  end if;
  return query select b.user_id,b.created_at from public.room_bans b where b.room_id=p_room_id order by b.created_at desc;
end;
$$;
revoke all on function public.list_room_bans(uuid) from public, anon;
grant execute on function public.list_room_bans(uuid) to authenticated;

-- Real configurable VIP permissions. The database remains authoritative even if a client is modified.
insert into public.app_settings(key,setting_key,value)
values ('vip_protection','vip_protection','{"min_vip":10,"protect_kick":true,"protect_ban":true,"protect_mute":true,"protect_down":true,"force_frame":true,"force_entry":true,"force_bubble":true,"force_special_id":true,"vip_id_color":"#FFD54A","frame_catalog_id":null,"entry_catalog_id":null,"bubble_catalog_id":null,"vip_id_frame_asset_id":null,"exclusive_gifts":true,"special_seat":true}'::jsonb)
on conflict(key) do update set value=public.app_settings.value || excluded.value, updated_at=now();

-- Existing authoritative moderation RPCs are recreated with the same signatures and configurable VIP checks.
create or replace function public.moderate_room_ban(p_room_id uuid,p_user_id uuid,p_banned boolean)
returns boolean language plpgsql security definer set search_path to '' as $$
declare actor uuid:=auth.uid(); owner_id uuid; target_vip integer:=0; target_until timestamptz; min_vip integer:=10; cfg jsonb:='{}'; is_admin boolean:=false;
begin
 if actor is null or p_user_id is null or actor=p_user_id then raise exception 'طلب غير صالح'; end if;
 select r.owner_id into owner_id from public.rooms r where r.id=p_room_id;
 if owner_id is null then raise exception 'الغرفة غير موجودة'; end if;
 is_admin:=exists(select 1 from public.user_roles ur where ur.user_id=actor and ur.role='admin');
 if actor<>owner_id and not is_admin and not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=actor and m.role in ('admin','moderator','owner')) then raise exception 'ليس لديك صلاحية إدارة أعضاء الغرفة'; end if;
 select coalesce(s.value,'{}'::jsonb) into cfg from public.app_settings s where s.key='vip_protection' limit 1;
 min_vip:=greatest(1,least(100,coalesce((cfg->>'min_vip')::integer,10)));
 select p.vip,p.vip_until into target_vip,target_until from public.profiles p where p.id=p_user_id;
 if p_banned and not is_admin and coalesce(cfg->>'protect_kick','true')::boolean and coalesce(target_vip,0)>=min_vip and (target_until is null or target_until>now()) then raise exception 'هذا المستخدم محمي بواسطة VIP ولا يمكن طرده'; end if;
 if p_banned and not is_admin and coalesce(cfg->>'protect_ban','true')::boolean and coalesce(target_vip,0)>=min_vip and (target_until is null or target_until>now()) then raise exception 'هذا المستخدم محمي بواسطة VIP ولا يمكن منعه'; end if;
 if p_banned then
  insert into public.room_bans(room_id,user_id,banned_by) values(p_room_id,p_user_id,actor) on conflict(room_id,user_id) do update set banned_by=excluded.banned_by,created_at=now();
  update public.room_seats set user_id=null,seat_status='available',updated_at=now() where room_id=p_room_id and user_id=p_user_id;
  delete from public.room_members where room_id=p_room_id and user_id=p_user_id;
 else delete from public.room_bans where room_id=p_room_id and user_id=p_user_id; end if;
 return true;
end; $$;

create or replace function public.set_room_seat(p_room_id uuid,p_seat_number integer,p_user_id uuid,p_seat_status text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare actor uuid:=auth.uid(); owner_mode boolean; current_seat_user uuid; protected_user uuid; target_vip integer:=0; target_until timestamptz; min_vip integer:=10; cfg jsonb:='{}'; is_admin boolean:=false; result_row public.room_seats;
begin
 if actor is null then raise exception 'سجّل الدخول أولاً'; end if;
 if p_room_id is null or p_seat_number is null or p_seat_number<0 or p_seat_number>19 then raise exception 'رقم المقعد غير صحيح'; end if;
 if p_seat_status not in ('available','locked','occupied','muted') then raise exception 'حالة المقعد غير صحيحة'; end if;
 if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=actor) then raise exception 'يجب أن تكون داخل الغرفة'; end if;
 select exists(select 1 from public.rooms where id=p_room_id and owner_id=actor) into owner_mode;
 is_admin:=exists(select 1 from public.user_roles ur where ur.user_id=actor and ur.role='admin');
 select coalesce(s.value,'{}'::jsonb) into cfg from public.app_settings s where s.key='vip_protection' limit 1;
 min_vip:=greatest(1,least(100,coalesce((cfg->>'min_vip')::integer,10)));
 select rs.user_id into current_seat_user from public.room_seats rs where rs.room_id=p_room_id and rs.seat_number=p_seat_number for update;
 protected_user:=case when p_user_id is not null then p_user_id when p_seat_status='available' and current_seat_user is not null then current_seat_user else null end;
 if protected_user is not null then
  select p.vip,p.vip_until into target_vip,target_until from public.profiles p where p.id=protected_user;
  if protected_user<>actor and not is_admin and coalesce(target_vip,0)>=min_vip and (target_until is null or target_until>now()) then
   if p_seat_status='muted' and coalesce(cfg->>'protect_mute','true')::boolean then raise exception 'هذا المستخدم محمي بواسطة VIP ولا يمكن كتمه'; end if;
   if p_seat_status='available' and coalesce(cfg->>'protect_down','true')::boolean then raise exception 'هذا المستخدم محمي بواسطة VIP ولا يمكن إنزاله من المايك'; end if;
  end if;
 end if;
 if p_user_id is not null then
  if p_user_id<>actor and not owner_mode and not is_admin then raise exception 'ليس لديك صلاحية تعيين مستخدم آخر'; end if;
  if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=p_user_id) then raise exception 'المستخدم ليس داخل الغرفة'; end if;
  if p_seat_status not in ('occupied','muted') then raise exception 'حالة المقعد لا تطابق المستخدم'; end if;
  if p_seat_status='muted' and not owner_mode and not is_admin then raise exception 'كتم المقعد من صلاحية مالك الغرفة'; end if;
  if exists(select 1 from public.room_seats where room_id=p_room_id and user_id=p_user_id and seat_number<>p_seat_number) then raise exception 'المستخدم يشغل مقعداً آخر'; end if;
  if current_seat_user is not null and current_seat_user<>actor and current_seat_user<>p_user_id and not owner_mode and not is_admin then raise exception 'المقعد مشغول'; end if;
  update public.room_seats set user_id=null,seat_status='available',updated_at=now() where room_id=p_room_id and user_id=p_user_id and seat_number<>p_seat_number;
 else
  if p_seat_status='locked' and not owner_mode then raise exception 'قفل المقاعد من صلاحية مالك الغرفة'; end if;
  if current_seat_user is not null and current_seat_user<>actor and not owner_mode and not is_admin then raise exception 'لا يمكنك إزالة مستخدم آخر من المقعد'; end if;
  if p_seat_status in ('muted','occupied') then raise exception 'المقعد يحتاج مستخدماً'; end if;
 end if;
 insert into public.room_seats(room_id,seat_number,user_id,seat_status,updated_at) values(p_room_id,p_seat_number,p_user_id,p_seat_status,now())
 on conflict(room_id,seat_number) do update set user_id=excluded.user_id,seat_status=excluded.seat_status,updated_at=now() returning * into result_row;
 return to_jsonb(result_row);
end; $$;

grant execute on function public.moderate_room_ban(uuid,uuid,boolean) to authenticated;
grant execute on function public.set_room_seat(uuid,integer,uuid,text) to authenticated;
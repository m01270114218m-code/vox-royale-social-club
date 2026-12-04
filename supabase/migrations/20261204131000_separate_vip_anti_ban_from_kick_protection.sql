create or replace function public.moderate_room_ban(p_room_id uuid,p_user_id uuid,p_banned boolean)
returns boolean language plpgsql security definer set search_path = '' as $function$
declare actor uuid:=auth.uid(); owner_id uuid; is_admin boolean:=false;
begin
 if actor is null or p_user_id is null or actor=p_user_id then raise exception 'طلب غير صالح'; end if;
 select r.owner_id into owner_id from public.rooms r where r.id=p_room_id;
 if owner_id is null then raise exception 'الغرفة غير موجودة'; end if;
 is_admin:=exists(select 1 from public.user_roles ur where ur.user_id=actor and ur.role='admin');
 if actor<>owner_id and not is_admin and not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=actor and m.role in ('admin','moderator','owner')) then raise exception 'ليس لديك صلاحية إدارة أعضاء الغرفة'; end if;
 if p_banned and not is_admin and public.vip_has_privilege(p_user_id,'anti_ban') then raise exception 'هذا المستخدم محمي من الحظر بواسطة ميزة VIP المضادة للحظر'; end if;
 if p_banned then
  insert into public.room_bans(room_id,user_id,banned_by) values(p_room_id,p_user_id,actor) on conflict(room_id,user_id) do update set banned_by=excluded.banned_by,created_at=now();
  update public.room_seats set user_id=null,seat_status='available',updated_at=now() where room_id=p_room_id and user_id=p_user_id;
  delete from public.room_members where room_id=p_room_id and user_id=p_user_id;
 else delete from public.room_bans where room_id=p_room_id and user_id=p_user_id; end if;
 return true;
end;
$function$;
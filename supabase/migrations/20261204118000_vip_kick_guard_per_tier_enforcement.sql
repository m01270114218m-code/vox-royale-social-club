create or replace function public.kick_room_member(p_room_id uuid,p_user_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $function$
declare
 actor uuid:=auth.uid(); owner_id uuid; target_vip integer:=0; target_until timestamptz;
 tier_cfg jsonb:='{}'::jsonb; tiers_cfg jsonb:='{}'::jsonb; protect_kick boolean:=false; is_admin boolean:=false;
begin
 if actor is null or p_room_id is null or p_user_id is null or actor=p_user_id then raise exception 'طلب غير صالح'; end if;
 select r.owner_id into owner_id from public.rooms r where r.id=p_room_id;
 if owner_id is null then raise exception 'الغرفة غير موجودة'; end if;
 is_admin:=exists(select 1 from public.user_roles ur where ur.user_id=actor and ur.role='admin');
 if actor<>owner_id and not is_admin and not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=actor and m.role in ('admin','moderator','owner')) then raise exception 'ليس لديك صلاحية إدارة أعضاء الغرفة'; end if;
 select coalesce(s.value,'{}'::jsonb) into tiers_cfg from public.app_settings s where s.key='vip_tiers' limit 1;
 select p.vip,p.vip_until into target_vip,target_until from public.profiles p where p.id=p_user_id;
 tier_cfg:=coalesce(tiers_cfg->'tiers'->coalesce(target_vip,0)::text,'{}'::jsonb);
 protect_kick:=coalesce((tier_cfg->'privileges'->>'kick_guard')::boolean,(tier_cfg->>'protect_kick')::boolean,(tier_cfg->>'kick_guard')::boolean,false);
 if not is_admin and target_vip between 1 and 6 and (target_until is null or target_until>now()) and protect_kick then raise exception 'هذا المستخدم محمي من الطرد بواسطة VIP'; end if;
 delete from public.room_seats where room_id=p_room_id and user_id=p_user_id;
 delete from public.room_members where room_id=p_room_id and user_id=p_user_id;
 return true;
end;
$function$;
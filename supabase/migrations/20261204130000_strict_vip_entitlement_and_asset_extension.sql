create or replace function public.vip_has_privilege(p_user_id uuid, p_key text)
returns boolean language sql stable security definer set search_path = '' as $function$
  select coalesce((select coalesce(p.vip,0) between 1 and 6 and p.vip_until is not null and p.vip_until>now()
    and coalesce((s.value->'tiers'->p.vip::text->'privileges'->>p_key)::boolean,false)
    from public.profiles p left join public.app_settings s on s.key='vip_tiers'
    where p.id=p_user_id and p.banned=false),false)
$function$;

create or replace function public.set_room_seat(p_room_id uuid,p_seat_number integer,p_user_id uuid,p_seat_status text)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare actor uuid:=auth.uid(); owner_mode boolean; current_seat_user uuid; protected_user uuid; is_admin boolean:=false; protect_mute boolean:=false; protect_down boolean:=false; result_row public.room_seats;
begin
 if actor is null then raise exception 'سجّل الدخول أولاً'; end if;
 if p_room_id is null or p_seat_number is null or p_seat_number<0 or p_seat_number>19 then raise exception 'رقم المقعد غير صحيح'; end if;
 if p_seat_status not in ('available','locked','occupied','muted') then raise exception 'حالة المقعد غير صحيحة'; end if;
 if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=actor) then raise exception 'يجب أن تكون داخل الغرفة'; end if;
 select exists(select 1 from public.rooms where id=p_room_id and owner_id=actor) into owner_mode;
 is_admin:=exists(select 1 from public.user_roles ur where ur.user_id=actor and ur.role='admin');
 select rs.user_id into current_seat_user from public.room_seats rs where rs.room_id=p_room_id and rs.seat_number=p_seat_number for update;
 protected_user:=case when p_user_id is not null then p_user_id when p_seat_status='available' and current_seat_user is not null then current_seat_user else null end;
 if protected_user is not null then
  protect_mute:=public.vip_has_privilege(protected_user,'anti_ban'); protect_down:=public.vip_has_privilege(protected_user,'kick_guard');
  if protected_user<>actor and not is_admin then
   if p_seat_status='muted' and protect_mute then raise exception 'هذا المستخدم محمي بواسطة VIP ولا يمكن كتمه'; end if;
   if p_seat_status='available' and protect_down then raise exception 'هذا المستخدم محمي بواسطة VIP ولا يمكن إنزاله من المايك'; end if;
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
end;
$function$;

create or replace function public.kick_room_member(p_room_id uuid,p_user_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $function$
declare actor uuid:=auth.uid(); owner_id uuid; is_admin boolean:=false;
begin
 if actor is null or p_room_id is null or p_user_id is null or actor=p_user_id then raise exception 'طلب غير صالح'; end if;
 select r.owner_id into owner_id from public.rooms r where r.id=p_room_id;
 if owner_id is null then raise exception 'الغرفة غير موجودة'; end if;
 is_admin:=exists(select 1 from public.user_roles ur where ur.user_id=actor and ur.role='admin');
 if actor<>owner_id and not is_admin and not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=actor and m.role in ('admin','moderator','owner')) then raise exception 'ليس لديك صلاحية إدارة أعضاء الغرفة'; end if;
 if not is_admin and public.vip_has_privilege(p_user_id,'kick_guard') then raise exception 'هذا المستخدم محمي من الطرد بواسطة VIP'; end if;
 delete from public.room_seats where room_id=p_room_id and user_id=p_user_id;
 delete from public.room_members where room_id=p_room_id and user_id=p_user_id;
 return true;
end;
$function$;

create or replace function public.purchase_vip(p_level integer)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare actor uuid:=auth.uid(); current_level integer:=0; current_expiry timestamptz; price bigint; duration_days integer:=30; balance bigint; new_expiry timestamptz; kind text; tier_cfg jsonb:='{}'::jsonb; global_cfg jsonb:='{}'::jsonb; asset_row record; force_special_id boolean:=true; id_start bigint; id_next bigint; id_candidate bigint; id_digits integer:=6; id_prefix text:=''; id_suffix text:=''; generated_special_id text;
begin
 if actor is null then raise exception 'سجل الدخول أولاً'; end if;
 if p_level is null or p_level<1 or p_level>6 then raise exception 'مستوى VIP غير صحيح'; end if;
 perform pg_advisory_xact_lock(hashtext(actor::text));
 select least(6,coalesce(vip,0)),vip_until into current_level,current_expiry from public.profiles where id=actor for update;
 select coalesce(s.value->'tiers'->p_level::text,'{}'::jsonb) into tier_cfg from public.app_settings s where s.key='vip_tiers' limit 1;
 select coalesce(s.value,'{}'::jsonb) into global_cfg from public.app_settings s where s.key='vip_protection' limit 1;
 price:=coalesce((tier_cfg->>'price_coins')::bigint,case p_level when 1 then 800000 when 2 then 2000000 when 3 then 5000000 when 4 then 10000000 when 5 then 18000000 when 6 then 30000000 else 0 end);
 duration_days:=greatest(1,least(3650,coalesce((tier_cfg->>'duration_days')::integer,30)));
 if price<=0 then raise exception 'سعر VIP غير مضبوط في لوحة التحكم'; end if;
 if current_level>0 and current_expiry is not null and current_expiry>now() and p_level<current_level then raise exception 'لا يمكن شراء مستوى أقل أثناء سريان المستوى الأعلى'; end if;
 kind:=case when current_level=0 or current_expiry is null or current_expiry<=now() then 'buy' when p_level=current_level then 'renew' else 'upgrade' end;
 update public.profiles set coins=coins-price,vip=p_level,vip_until=case when kind='renew' then greatest(current_expiry,now())+(duration_days||' days')::interval else now()+(duration_days||' days')::interval end,updated_at=now()
 where id=actor and coins>=price returning coins,vip_until into balance,new_expiry;
 if not found then raise exception 'رصيد غير كاف لشراء VIP'; end if;
 insert into public.user_vip(user_id,level,expires_at,updated_at) values(actor,p_level,new_expiry,now())
 on conflict(user_id) do update set level=excluded.level,expires_at=excluded.expires_at,updated_at=now();
 insert into public.vip_purchases(user_id,level,kind,price_coins,balance_after,expires_at) values(actor,p_level,kind,price,balance,new_expiry);
 insert into public.coin_ledger(sender_id,recipient_id,amount,kind) values(actor,actor,price,'vip_purchase');
 for asset_row in select key as asset_role,value as asset_id from jsonb_each_text(tier_cfg) where key ~ '^vip_.*_asset_id$' and value ~* '^[0-9a-f-]{36}$' loop
  insert into public.user_vip_asset_entitlements(user_id,vip_level,asset_id,asset_role,expires_at) values(actor,p_level,asset_row.asset_id::uuid,asset_row.asset_role,new_expiry)
  on conflict(user_id,vip_level,asset_id,asset_role) do update set expires_at=case when public.user_vip_asset_entitlements.expires_at is null then null else greatest(public.user_vip_asset_entitlements.expires_at,excluded.expires_at) end;
 end loop;
 update public.user_items ui set equipped=false from public.app_catalog c where ui.catalog_id=c.id and ui.user_id=actor and c.metadata->>'vip_managed'='true';
 for asset_row in
  select distinct c.id as catalog_id from public.app_catalog c join jsonb_each_text(tier_cfg) cfg on cfg.value ~* '^[0-9a-f-]{36}$' and (c.id::text=cfg.value or c.asset_id::text=cfg.value)
  where c.enabled=true and ((cfg.key in ('vip_frame_asset_id','frame_catalog_id') and c.kind='frame') or (cfg.key in ('vip_entrance_asset_id','entry_catalog_id') and c.kind='entry') or (cfg.key in ('vip_chat_bubble_asset_id','bubble_catalog_id') and c.kind='bubble') or (cfg.key='vip_badge_asset_id' and c.kind='vip') or (cfg.key='vip_entry_bar_asset_id' and c.kind='entry_bar') or (cfg.key='sid_catalog_id' and c.kind='sid') or (cfg.key='seat_catalog_id' and c.kind='seat'))
 loop
  insert into public.user_items(user_id,catalog_id,equipped,expires_at) values(actor,asset_row.catalog_id,true,new_expiry)
  on conflict(user_id,catalog_id) do update set equipped=true,expires_at=case when public.user_items.expires_at is null then null else greatest(public.user_items.expires_at,excluded.expires_at) end;
 end loop;
 force_special_id:=coalesce((tier_cfg->>'force_special_id')::boolean,(global_cfg->>'force_special_id')::boolean,true);
 if force_special_id and kind<>'renew' then
  id_start:=greatest(0,coalesce((tier_cfg->>'vip_id_start')::bigint,p_level*10000+1)); id_digits:=greatest(4,least(12,coalesce((tier_cfg->>'vip_id_digits')::integer,6)));
  id_prefix:=replace(coalesce(tier_cfg->>'vip_id_prefix',''),'{level}',p_level::text); id_suffix:=coalesce(tier_cfg->>'vip_id_suffix','');
  perform pg_advisory_xact_lock(hashtext('vip-special-id-global'));
  insert into public.vip_id_sequences(vip_level,next_value) values(p_level,id_start) on conflict(vip_level) do nothing;
  select next_value into id_next from public.vip_id_sequences where vip_level=p_level for update; id_candidate:=greatest(id_next,id_start);
  loop generated_special_id:=id_prefix||lpad(id_candidate::text,id_digits,'0')||id_suffix; exit when not exists(select 1 from public.profiles p where lower(btrim(p.special_id))=lower(btrim(generated_special_id)) and p.id<>actor); id_candidate:=id_candidate+1; end loop;
  update public.vip_id_sequences set next_value=id_candidate+1,updated_at=now() where vip_level=p_level;
  update public.profiles set special_id=generated_special_id,updated_at=now() where id=actor;
 end if;
 return jsonb_build_object('ok',true,'kind',kind,'balance',balance,'vip',jsonb_build_object('level',p_level,'expiresAt',new_expiry),'price',price,'duration_days',duration_days,'special_id',case when force_special_id and kind<>'renew' then generated_special_id else null end);
end;
$function$;
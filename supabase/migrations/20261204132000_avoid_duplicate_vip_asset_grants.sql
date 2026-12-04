-- Replace the conflicting INSERT .. ON CONFLICT path. The user_items BEFORE trigger
-- unequips other items of the same kind, so an upsert could target a row twice.
-- Update an existing owned asset first; insert only when it is not already owned.
create or replace function public.purchase_vip(p_level integer)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
 actor uuid:=auth.uid(); current_level integer:=0; current_expiry timestamptz;
 price bigint; duration_days integer:=30; balance bigint; new_expiry timestamptz;
 kind text; tier_cfg jsonb:='{}'::jsonb; global_cfg jsonb:='{}'::jsonb;
 asset_row record; force_special_id boolean:=true; id_start bigint; id_next bigint;
 id_candidate bigint; id_digits integer:=6; id_prefix text:=''; id_suffix text:='';
 generated_special_id text;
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
  update public.user_items ui set equipped=true,expires_at=case when ui.expires_at is null then null else greatest(ui.expires_at,new_expiry) end where ui.user_id=actor and ui.catalog_id=asset_row.catalog_id;
  if not found then insert into public.user_items(user_id,catalog_id,equipped,expires_at) values(actor,asset_row.catalog_id,true,new_expiry); end if;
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
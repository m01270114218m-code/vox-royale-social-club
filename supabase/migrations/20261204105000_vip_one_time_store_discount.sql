create table if not exists public.vip_store_discount_redemptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  vip_level integer not null check (vip_level between 1 and 6),
  vip_until timestamptz not null,
  catalog_id uuid not null references public.app_catalog(id),
  original_price bigint not null,
  paid_price bigint not null,
  created_at timestamptz not null default now(),
  unique(user_id,vip_level,vip_until)
);
alter table public.vip_store_discount_redemptions enable row level security;

create or replace function public.purchase_catalog_item_with_vip_discount(p_catalog_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_item public.app_catalog;
  v_profile public.profiles;
  v_tier jsonb := '{}'::jsonb;
  v_privileges jsonb := '{}'::jsonb;
  v_discount integer := 0;
  v_discount_used boolean := false;
  v_applied integer := 0;
  v_price bigint;
  v_balance bigint;
  v_expires timestamptz;
begin
  if v_actor is null then raise exception 'سجّل الدخول أولاً'; end if;
  perform pg_advisory_xact_lock(hashtext(v_actor::text || ':store-purchase'));
  select * into v_profile from public.profiles where id=v_actor and not banned for update;
  if v_profile.id is null then raise exception 'الحساب غير متاح'; end if;
  select * into v_item from public.app_catalog where id=p_catalog_id and enabled=true for update;
  if v_item.id is null then raise exception 'العنصر غير متاح'; end if;
  if v_item.kind not in ('frame','entry','bubble','sid','seat','badge','vip') then raise exception 'هذا العنصر لا يمكن شراؤه من المتجر'; end if;
  if v_item.price<0 then raise exception 'سعر العنصر غير صالح'; end if;
  if v_item.kind='sid' then
    if not v_item.in_store then raise exception 'هذا الرقم المميز مملوك بالفعل'; end if;
    if exists(select 1 from public.user_items ui join public.app_catalog c on c.id=ui.catalog_id where ui.user_id=v_actor and c.kind='sid' and ui.catalog_id<>v_item.id and (ui.expires_at is null or ui.expires_at>now())) then raise exception 'لديك رقم مميز نشط بالفعل'; end if;
    if exists(select 1 from public.user_items ui where ui.catalog_id=v_item.id and ui.user_id<>v_actor and (ui.expires_at is null or ui.expires_at>now())) then raise exception 'هذا الرقم المميز مملوك بالفعل'; end if;
  end if;
  v_price := v_item.price;
  if coalesce(v_profile.vip,0)>0 and v_profile.vip_until is not null and v_profile.vip_until>now() then
    select coalesce(s.value->'tiers'->v_profile.vip::text,'{}'::jsonb) into v_tier from public.app_settings s where s.key='vip_tiers' limit 1;
    v_privileges := coalesce(v_tier->'privileges','{}'::jsonb);
    v_discount := greatest(0,least(90,coalesce((v_tier->>'store_discount_percent')::integer,0)));
    if coalesce((v_privileges->>'store_discount')::boolean,false) and v_discount>0 then
      select exists(select 1 from public.vip_store_discount_redemptions r where r.user_id=v_actor and r.vip_level=v_profile.vip and r.vip_until=v_profile.vip_until) into v_discount_used;
      if not v_discount_used then v_applied:=v_discount; v_price:=floor(v_item.price*(100-v_discount)::numeric/100)::bigint; end if;
    end if;
  end if;
  update public.profiles set coins=coins-v_price,updated_at=now() where id=v_actor and coins>=v_price returning coins into v_balance;
  if not found then raise exception 'رصيد غير كاف'; end if;
  perform public.merge_owned_asset_item(v_actor,v_item.id,v_item.duration_days,false);
  update public.user_items set equipped=false where user_id=v_actor and catalog_id in (select id from public.app_catalog where kind=v_item.kind);
  update public.user_items set equipped=true where user_id=v_actor and catalog_id=v_item.id;
  select expires_at into v_expires from public.user_items where user_id=v_actor and catalog_id=v_item.id;
  if v_item.kind='sid' then
    update public.app_catalog set in_store=false,updated_at=now() where id=v_item.id;
    update public.profiles set special_id=v_item.name,updated_at=now() where id=v_actor;
    if v_item.name ~ '^[0-9]+$' then update public.rooms set room_uid=v_item.name::bigint,updated_at=now() where owner_id=v_actor; end if;
  elsif v_item.kind='vip' then
    update public.profiles set vip=v_item.rank,vip_until=v_expires,updated_at=now() where id=v_actor;
  end if;
  if v_applied>0 then
    insert into public.vip_store_discount_redemptions(user_id,vip_level,vip_until,catalog_id,original_price,paid_price)
    values(v_actor,v_profile.vip,v_profile.vip_until,v_item.id,v_item.price,v_price);
  end if;
  insert into public.coin_ledger(sender_id,recipient_id,amount,kind) values(v_actor,v_actor,v_price,'store_purchase');
  return jsonb_build_object('ok',true,'balance',v_balance,'catalog_id',v_item.id,'original_price',v_item.price,'paid_price',v_price,'discount_percent',v_applied,'discount_applied',v_applied>0,'discount_used',v_discount_used,'expires_at',v_expires);
end;
$$;
revoke all on function public.purchase_catalog_item_with_vip_discount(uuid) from public,anon;
grant execute on function public.purchase_catalog_item_with_vip_discount(uuid) to authenticated;
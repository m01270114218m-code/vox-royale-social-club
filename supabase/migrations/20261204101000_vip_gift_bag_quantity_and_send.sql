alter table public.user_items
  add column if not exists quantity integer not null default 1;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.user_items'::regclass and conname='user_items_quantity_positive') then
    alter table public.user_items add constraint user_items_quantity_positive check (quantity >= 1);
  end if;
end;
$$;

create or replace function public.merge_owned_asset_item(p_user_id uuid,p_catalog_id uuid,p_days integer,p_equipped boolean default false)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare
  v_catalog public.app_catalog;
  v_primary public.user_items;
  v_has_permanent boolean := false;
  v_remaining interval := interval '0';
begin
  select * into v_catalog from public.app_catalog where id=p_catalog_id;
  if v_catalog.id is null then raise exception 'العنصر غير موجود'; end if;
  if v_catalog.asset_id is null or v_catalog.kind not in ('frame','entry','bubble','seat','vip') then
    insert into public.user_items(user_id,catalog_id,expires_at,equipped,quantity)
    values(p_user_id,p_catalog_id,case when coalesce(p_days,0)>0 then now()+make_interval(days=>p_days) else null end,p_equipped,1)
    on conflict(user_id,catalog_id) do update
      set expires_at=case when excluded.expires_at is null or public.user_items.expires_at is null then null else greatest(public.user_items.expires_at,now())+(excluded.expires_at-now()) end,
          equipped=excluded.equipped,
          quantity=case when v_catalog.kind='gift' then public.user_items.quantity+1 else public.user_items.quantity end
    returning id into v_primary.id;
    return v_primary.id;
  end if;
  select ui.* into v_primary from public.user_items ui join public.app_catalog c on c.id=ui.catalog_id
  where ui.user_id=p_user_id and c.asset_id=v_catalog.asset_id and c.kind=v_catalog.kind and (v_catalog.kind<>'vip' or c.rank=v_catalog.rank)
  order by (ui.catalog_id=p_catalog_id) desc,ui.created_at asc limit 1 for update of ui;
  if v_primary.id is null then
    insert into public.user_items(user_id,catalog_id,expires_at,equipped,quantity)
    values(p_user_id,p_catalog_id,case when coalesce(p_days,0)>0 then now()+make_interval(days=>p_days) else null end,p_equipped,1)
    returning id into v_primary.id;
    return v_primary.id;
  end if;
  select coalesce(bool_or(ui.expires_at is null),false),coalesce(sum(greatest(ui.expires_at-now(),interval '0')),interval '0')
  into v_has_permanent,v_remaining
  from public.user_items ui join public.app_catalog c on c.id=ui.catalog_id
  where ui.user_id=p_user_id and c.asset_id=v_catalog.asset_id and c.kind=v_catalog.kind and (v_catalog.kind<>'vip' or c.rank=v_catalog.rank);
  update public.user_items set catalog_id=p_catalog_id,
    expires_at=case when v_has_permanent or coalesce(p_days,0)<=0 then null else now()+v_remaining+make_interval(days=>p_days) end,
    equipped=p_equipped where id=v_primary.id;
  delete from public.user_items ui using public.app_catalog c
  where c.id=ui.catalog_id and ui.user_id=p_user_id and c.asset_id=v_catalog.asset_id and c.kind=v_catalog.kind
    and (v_catalog.kind<>'vip' or c.rank=v_catalog.rank) and ui.id<>v_primary.id;
  return v_primary.id;
end;
$function$;

create or replace function private.grant_vip_tier_gifts_on_purchase()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_tier jsonb := '{}'::jsonb;
  v_privileges jsonb := '{}'::jsonb;
  v_ids text[] := array[]::text[];
  v_id text;
  v_catalog_id uuid;
  v_gift_name text;
  v_count integer := 1;
begin
  select coalesce(s.value->'tiers'->new.level::text,'{}'::jsonb) into v_tier
  from public.app_settings s where s.key='vip_tiers' limit 1;
  v_privileges := coalesce(v_tier->'privileges','{}'::jsonb);
  if coalesce((v_privileges->>'birthday_gift')::boolean,false) then
    v_id := nullif(v_tier->>'birthday_gift_catalog_id','');
    v_count := greatest(1,least(100,coalesce((v_tier->>'birthday_gift_count')::integer,1)));
    if v_id is not null and v_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_catalog_id := v_id::uuid;
      select c.name into v_gift_name from public.app_catalog c join public.app_assets a on a.id=c.asset_id and a.is_active=true
      where c.id=v_catalog_id and c.kind='gift' and c.enabled=true limit 1;
      if v_gift_name is not null then
        insert into public.user_items(user_id,catalog_id,equipped,expires_at,quantity) values(new.user_id,v_catalog_id,false,null,v_count)
        on conflict(user_id,catalog_id) do update set quantity=public.user_items.quantity+excluded.quantity;
        if found then
          insert into public.app_notifications(user_id,title,body,kind,coins,catalog_id)
          values(new.user_id,'هدية عيد الميلاد','تمت إضافة '||v_gift_name||' ×'||v_count||' إلى حقيبتك','gift',0,v_catalog_id);
        end if;
      end if;
    end if;
  end if;
  if coalesce((v_tier->>'exclusive_gifts')::boolean,false) and jsonb_typeof(v_tier->'vip_gift_catalog_ids')='array' then
    select coalesce(array_agg(value),array[]::text[]) into v_ids from jsonb_array_elements_text(v_tier->'vip_gift_catalog_ids') as ids(value);
  end if;
  if coalesce((v_privileges->>'privilege_gift')::boolean,false) and jsonb_typeof(v_tier->'privilege_gift_catalog_ids')='array' then
    select coalesce(array_agg(value),array[]::text[]) into v_ids from (
      select unnest(v_ids) as value union select jsonb_array_elements_text(v_tier->'privilege_gift_catalog_ids')
    ) gift_ids;
  end if;
  foreach v_id in array v_ids loop
    if v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then continue; end if;
    v_catalog_id := v_id::uuid;
    select c.name into v_gift_name from public.app_catalog c join public.app_assets a on a.id=c.asset_id and a.is_active=true
    where c.id=v_catalog_id and c.kind='gift' and c.enabled=true limit 1;
    if v_gift_name is null then continue; end if;
    insert into public.user_items(user_id,catalog_id,equipped,expires_at,quantity) values(new.user_id,v_catalog_id,false,null,1)
    on conflict(user_id,catalog_id) do update set quantity=public.user_items.quantity+1;
    if found then
      insert into public.app_notifications(user_id,title,body,kind,coins,catalog_id)
      values(new.user_id,'هدية VIP جديدة','تمت إضافة '||v_gift_name||' إلى حقيبتك','gift',0,v_catalog_id);
    end if;
    v_gift_name := null;
  end loop;
  return new;
end;
$$;

create or replace function public.send_owned_catalog_gift(p_catalog_id uuid,p_receiver_id uuid,p_room_id uuid,p_quantity integer default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sender uuid := auth.uid();
  v_quantity integer;
  v_price bigint;
  v_name text;
begin
  if v_sender is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_catalog_id is null or p_receiver_id is null or p_room_id is null then raise exception 'بيانات الهدية غير مكتملة'; end if;
  if p_quantity is null or p_quantity<1 or p_quantity>520 then raise exception 'كمية غير صحيحة'; end if;
  if exists(select 1 from public.profiles where id=v_sender and banned=true) then raise exception 'الحساب محظور'; end if;
  if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=v_sender) then raise exception 'يجب أن تكون داخل الغرفة'; end if;
  if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=p_receiver_id) then raise exception 'المستلم ليس موجودًا في الغرفة'; end if;
  select c.name,c.price into v_name,v_price from public.app_catalog c join public.app_assets a on a.id=c.asset_id and a.is_active=true
  where c.id=p_catalog_id and c.kind='gift';
  if not found then raise exception 'الهدية غير متاحة'; end if;
  select ui.quantity into v_quantity from public.user_items ui where ui.user_id=v_sender and ui.catalog_id=p_catalog_id
    and (ui.expires_at is null or ui.expires_at>now()) for update;
  if not found or v_quantity<p_quantity then raise exception 'عدد الهدايا في حقيبتك غير كاف'; end if;
  if v_quantity=p_quantity then delete from public.user_items where user_id=v_sender and catalog_id=p_catalog_id;
  else update public.user_items set quantity=quantity-p_quantity where user_id=v_sender and catalog_id=p_catalog_id; end if;
  update public.profiles set gift_value=coalesce(gift_value,0)+(coalesce(v_price,0)*p_quantity),
    diamonds=coalesce(diamonds,0)+(coalesce(v_price,0)*p_quantity),updated_at=now()
  where id=p_receiver_id and not banned;
  if not found then raise exception 'المستلم غير متاح'; end if;
  insert into public.app_notifications(user_id,title,body,kind,coins,catalog_id)
  values(p_receiver_id,'هدية مستلمة','أرسل لك '||v_name||' ×'||p_quantity,'gift',0,p_catalog_id);
  insert into public.room_gift_events(room_id,sender_id,receiver_id,catalog_id,gift_name,quantity,total_price,metadata,lucky_multiplier,lucky_win)
  values(p_room_id,v_sender,p_receiver_id,p_catalog_id,v_name,p_quantity,0,
    jsonb_build_object('source','gift_bag','unit_price_before_discount',v_price,'unit_price_after_discount',0,'discount_percent',100),0,0);
  return jsonb_build_object('ok',true,'gift_name',v_name,'quantity',p_quantity,'receiver_id',p_receiver_id);
end;
$$;

revoke all on function public.send_owned_catalog_gift(uuid,uuid,uuid,integer) from public,anon;
grant execute on function public.send_owned_catalog_gift(uuid,uuid,uuid,integer) to authenticated;
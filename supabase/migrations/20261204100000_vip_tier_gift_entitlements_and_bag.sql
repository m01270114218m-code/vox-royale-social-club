create schema if not exists private;

create or replace function private.grant_vip_tier_gifts_on_purchase()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tier jsonb := '{}'::jsonb;
  v_privileges jsonb := '{}'::jsonb;
  v_ids text[] := array[]::text[];
  v_id text;
  v_catalog_id uuid;
  v_gift_name text;
begin
  select coalesce(s.value -> 'tiers' -> new.level::text, '{}'::jsonb)
    into v_tier
  from public.app_settings s
  where s.key = 'vip_tiers'
  limit 1;

  v_privileges := coalesce(v_tier -> 'privileges', '{}'::jsonb);

  if coalesce((v_privileges ->> 'birthday_gift')::boolean, false) then
    v_id := nullif(v_tier ->> 'birthday_gift_catalog_id', '');
    if v_id is not null and v_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_ids := array_append(v_ids, v_id);
    end if;
  end if;

  if coalesce((v_tier ->> 'exclusive_gifts')::boolean, false) and jsonb_typeof(v_tier -> 'vip_gift_catalog_ids') = 'array' then
    select coalesce(array_agg(value), array[]::text[])
      into v_ids
    from (
      select unnest(v_ids) as value
      union
      select jsonb_array_elements_text(v_tier -> 'vip_gift_catalog_ids')
    ) gift_ids;
  end if;

  if coalesce((v_privileges ->> 'privilege_gift')::boolean, false) and jsonb_typeof(v_tier -> 'privilege_gift_catalog_ids') = 'array' then
    select coalesce(array_agg(value), array[]::text[])
      into v_ids
    from (
      select unnest(v_ids) as value
      union
      select jsonb_array_elements_text(v_tier -> 'privilege_gift_catalog_ids')
    ) gift_ids;
  end if;

  foreach v_id in array v_ids loop
    if v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      continue;
    end if;

    v_catalog_id := v_id::uuid;
    select c.name into v_gift_name
    from public.app_catalog c
    join public.app_assets a on a.id = c.asset_id and a.is_active = true
    where c.id = v_catalog_id and c.kind = 'gift' and c.enabled = true
    limit 1;

    if v_gift_name is null then
      continue;
    end if;

    insert into public.user_items(user_id, catalog_id, equipped, expires_at)
    values (new.user_id, v_catalog_id, false, null)
    on conflict (user_id, catalog_id) do nothing;

    if found then
      insert into public.app_notifications(user_id, title, body, kind, coins, catalog_id)
      values (new.user_id, 'هدية VIP جديدة', 'تمت إضافة ' || v_gift_name || ' إلى حقيبتك', 'gift', 0, v_catalog_id);
    end if;

    v_gift_name := null;
  end loop;

  return new;
end;
$$;

revoke all on function private.grant_vip_tier_gifts_on_purchase() from public, anon, authenticated;

drop trigger if exists grant_vip_tier_gifts_after_purchase on public.vip_purchases;
create trigger grant_vip_tier_gifts_after_purchase
after insert on public.vip_purchases
for each row execute function private.grant_vip_tier_gifts_on_purchase();
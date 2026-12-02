-- Prevent VIP tier configuration saves from failing with
-- "ON CONFLICT DO UPDATE command cannot affect row a second time".
-- Grant each VIP catalog item independently instead of bulk-upserting a
-- source set that may contain repeated/legacy references.

create or replace function private.sync_vip_tier_entitlements()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_root jsonb := '{}'::jsonb;
  v_tier jsonb := '{}'::jsonb;
  v_ids text[] := array[]::text[];
  v_gifts text[] := array[]::text[];
  v_id text;
  v_catalog_id uuid;
  v_kind text;
  v_equipped boolean;
begin
  if coalesce(new.vip, 0) < 1 or new.vip > 12 then
    return new;
  end if;

  if new.vip_until is not null and new.vip_until <= now() then
    return new;
  end if;

  select coalesce(s.value, '{}'::jsonb)
    into v_root
    from public.app_settings s
   where s.key = 'vip_tiers'
   limit 1;

  v_tier := coalesce(v_root -> 'tiers' -> (new.vip::text), '{}'::jsonb);

  select coalesce(array_agg(distinct u.x order by u.x), array[]::text[])
    into v_ids
    from unnest(array[
      nullif(v_tier ->> 'badge_catalog_id', ''),
      nullif(v_tier ->> 'frame_catalog_id', ''),
      nullif(v_tier ->> 'entry_catalog_id', ''),
      nullif(v_tier ->> 'bubble_catalog_id', ''),
      nullif(v_tier ->> 'seat_catalog_id', ''),
      nullif(v_tier ->> 'sid_catalog_id', '')
    ]) as u(x)
   where u.x is not null;

  if jsonb_typeof(v_tier -> 'vip_gift_catalog_ids') = 'array' then
    select coalesce(array_agg(distinct x.value order by x.value), array[]::text[])
      into v_gifts
      from jsonb_array_elements_text(v_tier -> 'vip_gift_catalog_ids') as x(value)
     where nullif(x.value, '') is not null;

    v_ids := ARRAY(
      select distinct u.x
      from unnest(v_ids || v_gifts) as u(x)
      where u.x is not null
      order by u.x
    );
  end if;

  foreach v_id in array v_ids loop
    if v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      continue;
    end if;

    select c.id, c.kind
      into v_catalog_id, v_kind
      from public.app_catalog c
      join public.app_assets a on a.id = c.asset_id
     where c.id::text = v_id
       and c.enabled = true
       and a.is_active = true
       and coalesce(nullif(a.path, ''), nullif(a.storage_path, '')) is not null
     limit 1;

    if v_catalog_id is null then
      continue;
    end if;

    v_equipped := case
      when v_kind = 'frame' then coalesce((v_tier ->> 'force_frame')::boolean, true)
      when v_kind = 'entry' then coalesce((v_tier ->> 'force_entry')::boolean, true)
      when v_kind = 'bubble' then coalesce((v_tier ->> 'force_bubble')::boolean, true)
      when v_kind = 'seat' then coalesce((v_tier ->> 'special_seat')::boolean, true)
      else false
    end;

    perform pg_advisory_xact_lock(hashtextextended(new.id::text || ':' || v_catalog_id::text, 0));

    update public.user_items
       set expires_at = case
             when expires_at is null or new.vip_until is null then null
             else greatest(expires_at, new.vip_until)
           end,
           equipped = equipped or v_equipped
     where user_id = new.id
       and catalog_id = v_catalog_id;

    if not found then
      insert into public.user_items(user_id, catalog_id, equipped, expires_at)
      values(new.id, v_catalog_id, v_equipped, new.vip_until);
    end if;
  end loop;

  if nullif(v_tier ->> 'vip_id_frame_asset_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    insert into public.user_vip_asset_entitlements(user_id, vip_level, asset_id, asset_role, expires_at)
    select new.id, new.vip, a.id, 'vip_id_frame', new.vip_until
      from public.app_assets a
     where a.id::text = v_tier ->> 'vip_id_frame_asset_id'
       and a.is_active = true
    on conflict (user_id, vip_level, asset_id, asset_role) do update
      set expires_at = excluded.expires_at,
          granted_at = now();
  end if;

  if coalesce((v_tier ->> 'force_special_id')::boolean, false)
     and (v_tier ->> 'vip_id_color') ~* '^#[0-9a-f]{6}$' then
    update public.profiles
       set id_color = v_tier ->> 'vip_id_color'
     where id = new.id
       and id_color is distinct from (v_tier ->> 'vip_id_color');
  end if;

  return new;
end;
$$;

revoke all on function private.sync_vip_tier_entitlements() from public, anon, authenticated;

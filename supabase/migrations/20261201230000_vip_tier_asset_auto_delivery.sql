create schema if not exists private;

create table if not exists public.user_vip_asset_entitlements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  vip_level integer not null check (vip_level between 1 and 12),
  asset_id uuid not null references public.app_assets(id) on delete cascade,
  asset_role text not null,
  expires_at timestamptz,
  granted_at timestamptz not null default now(),
  primary key (user_id, vip_level, asset_id, asset_role)
);

alter table public.user_vip_asset_entitlements enable row level security;
drop policy if exists "Users can read their VIP asset entitlements" on public.user_vip_asset_entitlements;
create policy "Users can read their VIP asset entitlements"
on public.user_vip_asset_entitlements for select to authenticated
using (user_id = (select auth.uid()));
grant select on public.user_vip_asset_entitlements to authenticated;

create or replace function private.sync_vip_tier_entitlements()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_root jsonb := '{}'::jsonb;
  v_tier jsonb := '{}'::jsonb;
  v_ids text[] := array[]::text[];
  v_gifts text[] := array[]::text[];
  v_id text;
begin
  if coalesce(new.vip, 0) < 1 or new.vip > 12 then return new; end if;
  if new.vip_until is not null and new.vip_until <= now() then return new; end if;
  select coalesce(s.value, '{}'::jsonb) into v_root from public.app_settings s where s.key = 'vip_tiers' limit 1;
  v_tier := coalesce(v_root -> 'tiers' -> (new.vip::text), '{}'::jsonb);
  v_ids := array_remove(array[
    nullif(v_tier ->> 'badge_catalog_id', ''),
    nullif(v_tier ->> 'frame_catalog_id', ''),
    nullif(v_tier ->> 'entry_catalog_id', ''),
    nullif(v_tier ->> 'bubble_catalog_id', ''),
    nullif(v_tier ->> 'seat_catalog_id', ''),
    nullif(v_tier ->> 'sid_catalog_id', '')
  ], null);
  if jsonb_typeof(v_tier -> 'vip_gift_catalog_ids') = 'array' then
    select coalesce(array_agg(x.value), array[]::text[]) into v_gifts
    from jsonb_array_elements_text(v_tier -> 'vip_gift_catalog_ids') as x(value);
    v_ids := v_ids || v_gifts;
  end if;
  foreach v_id in array v_ids loop
    if v_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      insert into public.user_items(user_id, catalog_id, equipped, expires_at)
      select new.id, c.id,
        case
          when c.kind = 'frame' then coalesce((v_tier ->> 'force_frame')::boolean, true)
          when c.kind = 'entry' then coalesce((v_tier ->> 'force_entry')::boolean, true)
          when c.kind = 'bubble' then coalesce((v_tier ->> 'force_bubble')::boolean, true)
          when c.kind = 'seat' then coalesce((v_tier ->> 'special_seat')::boolean, true)
          else false
        end,
        new.vip_until
      from public.app_catalog c join public.app_assets a on a.id = c.asset_id
      where c.id::text = v_id and c.enabled = true and a.is_active = true
        and coalesce(nullif(a.path, ''), nullif(a.storage_path, '')) is not null
      on conflict (user_id, catalog_id) do update
        set expires_at = case
              when public.user_items.expires_at is null or excluded.expires_at is null then null
              else greatest(public.user_items.expires_at, excluded.expires_at)
            end,
            equipped = public.user_items.equipped or excluded.equipped;
    end if;
  end loop;
  if nullif(v_tier ->> 'vip_id_frame_asset_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    insert into public.user_vip_asset_entitlements(user_id, vip_level, asset_id, asset_role, expires_at)
    select new.id, new.vip, a.id, 'vip_id_frame', new.vip_until
    from public.app_assets a where a.id::text = v_tier ->> 'vip_id_frame_asset_id' and a.is_active = true
    on conflict (user_id, vip_level, asset_id, asset_role) do update
      set expires_at = excluded.expires_at, granted_at = now();
  end if;
  if coalesce((v_tier ->> 'force_special_id')::boolean, false)
     and (v_tier ->> 'vip_id_color') ~* '^#[0-9a-f]{6}$' then
    update public.profiles set id_color = v_tier ->> 'vip_id_color'
    where id = new.id and id_color is distinct from (v_tier ->> 'vip_id_color');
  end if;
  return new;
end;
$$;
revoke all on function private.sync_vip_tier_entitlements() from public, anon, authenticated;

drop trigger if exists sync_vip_tier_entitlements on public.profiles;
create trigger sync_vip_tier_entitlements
after insert or update of vip, vip_until on public.profiles
for each row execute function private.sync_vip_tier_entitlements();

-- Consolidate owner/equipped asset visibility into one policy per resource
-- to avoid unnecessary permissive-policy evaluation on every asset read.

drop policy if exists app_catalog_equipped_items_read on public.app_catalog;
drop policy if exists app_catalog_owned_items_read on public.app_catalog;
create policy app_catalog_owned_or_equipped_items_read
on public.app_catalog
for select
to authenticated
using (
  exists (
    select 1
    from public.user_items ui
    where ui.catalog_id = app_catalog.id
      and (
        ui.user_id = (select auth.uid())
        or (
          ui.equipped = true
          and (ui.expires_at is null or ui.expires_at > now())
        )
      )
  )
);

drop policy if exists assets_equipped_read on public.app_assets;
drop policy if exists assets_owned_cosmetics_read on public.app_assets;
create policy assets_owned_or_equipped_read
on public.app_assets
for select
to authenticated
using (
  exists (
    select 1
    from public.app_catalog c
    join public.user_items ui on ui.catalog_id = c.id
    where c.asset_id = app_assets.id
      and (
        ui.user_id = (select auth.uid())
        or (
          ui.equipped = true
          and (ui.expires_at is null or ui.expires_at > now())
        )
      )
  )
);

drop policy if exists storage_equipped_catalog_read on storage.objects;
drop policy if exists storage_owned_cosmetics_read on storage.objects;
create policy storage_owned_or_equipped_cosmetics_read
on storage.objects
for select
to authenticated
using (
  bucket_id = 'app-assets'
  and exists (
    select 1
    from public.app_assets a
    join public.app_catalog c on c.asset_id = a.id
    join public.user_items ui on ui.catalog_id = c.id
    where a.path = objects.name
      and (
        ui.user_id = (select auth.uid())
        or (
          ui.equipped = true
          and (ui.expires_at is null or ui.expires_at > now())
        )
      )
  )
);

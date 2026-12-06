-- Preserve access to the exact uploaded asset for a user's own purchased
-- cosmetics, even when the store listing is unpublished or disabled.
-- Other users can only read assets that are actively equipped and unexpired.

drop policy if exists assets_owned_cosmetics_read on public.app_assets;
create policy assets_owned_cosmetics_read
on public.app_assets
for select
to authenticated
using (
  exists (
    select 1
    from public.app_catalog c
    join public.user_items ui on ui.catalog_id = c.id
    where c.asset_id = app_assets.id
      and ui.user_id = (select auth.uid())
      and (ui.expires_at is null or ui.expires_at > now())
  )
);

drop policy if exists storage_owned_cosmetics_read on storage.objects;
create policy storage_owned_cosmetics_read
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
      and ui.user_id = (select auth.uid())
      and (ui.expires_at is null or ui.expires_at > now())
  )
);

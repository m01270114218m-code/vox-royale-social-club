-- Keep the exact asset backing a purchased/equipped cosmetic readable to other
-- authenticated users, even after the item is unpublished or disabled.
-- This exposes only catalog/asset rows that are actively equipped and unexpired.

drop policy if exists app_catalog_equipped_items_read on public.app_catalog;
create policy app_catalog_equipped_items_read
on public.app_catalog
for select
to authenticated
using (
  exists (
    select 1
    from public.user_items ui
    where ui.catalog_id = app_catalog.id
      and ui.equipped = true
      and (ui.expires_at is null or ui.expires_at > now())
  )
);

drop policy if exists assets_equipped_read on public.app_assets;
create policy assets_equipped_read
on public.app_assets
for select
to authenticated
using (
  exists (
    select 1
    from public.app_catalog c
    join public.user_items ui on ui.catalog_id = c.id
    where c.asset_id = app_assets.id
      and ui.equipped = true
      and (ui.expires_at is null or ui.expires_at > now())
  )
);

drop policy if exists storage_equipped_catalog_read on storage.objects;
create policy storage_equipped_catalog_read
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
      and ui.equipped = true
      and (ui.expires_at is null or ui.expires_at > now())
  )
);

-- Do not hide an already-equipped cosmetic merely because an admin disabled
-- its store listing. Only currently equipped, unexpired items are exposed.
create or replace view public.public_equipped_items
with (security_barrier = true, security_invoker = true)
as
select ui.id, ui.user_id, ui.catalog_id, ui.equipped, ui.expires_at
from public.user_items ui
join public.app_catalog c on c.id = ui.catalog_id
where ui.equipped = true
  and (ui.expires_at is null or ui.expires_at > now());

grant select on public.public_equipped_items to authenticated;

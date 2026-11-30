-- Users can see disabled/unpublished catalog rows only when they own an item for them.
create policy app_catalog_owned_items_read
on public.app_catalog
for select
to authenticated
using (
  exists (
    select 1
    from public.user_items ui
    where ui.catalog_id = app_catalog.id
      and ui.user_id = (select auth.uid())
  )
);

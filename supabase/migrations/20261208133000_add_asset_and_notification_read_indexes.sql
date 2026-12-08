create index if not exists app_notifications_user_created_idx
  on public.app_notifications (user_id, created_at desc);

create index if not exists asset_section_assignments_section_asset_idx
  on public.asset_section_assignments (section, asset_id);

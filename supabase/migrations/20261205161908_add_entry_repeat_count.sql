alter table public.asset_presentation_controls
  add column if not exists repeat_count integer not null default 1;

alter table public.asset_presentation_controls
  drop constraint if exists asset_presentation_controls_repeat_count_check;

alter table public.asset_presentation_controls
  add constraint asset_presentation_controls_repeat_count_check
  check (repeat_count >= 1 and repeat_count <= 100);

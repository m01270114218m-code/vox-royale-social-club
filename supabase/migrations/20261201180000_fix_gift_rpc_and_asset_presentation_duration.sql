alter table public.asset_presentation_controls
  add column if not exists duration_ms integer not null default 0;

alter table public.asset_presentation_controls
  drop constraint if exists asset_presentation_controls_duration_ms_check;

alter table public.asset_presentation_controls
  add constraint asset_presentation_controls_duration_ms_check
  check (duration_ms >= 0 and duration_ms <= 60000);

drop function if exists public.send_catalog_gift(uuid,uuid,uuid,integer);

grant execute on function public.send_catalog_gift(uuid,uuid,uuid,integer,uuid,integer,integer) to authenticated;
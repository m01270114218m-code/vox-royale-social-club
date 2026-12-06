-- Make admin changes to per-asset size, speed, duration and linked audio
-- arrive in open app sessions immediately through Supabase Realtime.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'asset_presentation_controls'
  ) then
    alter publication supabase_realtime add table public.asset_presentation_controls;
  end if;
end $$;

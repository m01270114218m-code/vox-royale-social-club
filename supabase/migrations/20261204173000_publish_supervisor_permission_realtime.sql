do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='app_supervisor_permissions') then
    alter publication supabase_realtime add table public.app_supervisor_permissions;
  end if;
end $$;
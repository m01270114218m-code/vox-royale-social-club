begin;

create table if not exists public.asset_section_assignments (
  asset_id uuid not null references public.app_assets(id) on delete cascade,
  section text not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  primary key (asset_id, section),
  constraint asset_section_assignments_section_nonempty check (length(btrim(section)) > 0)
);

alter table public.asset_section_assignments enable row level security;

drop policy if exists "asset section assignments read" on public.asset_section_assignments;
create policy "asset section assignments read" on public.asset_section_assignments
  for select to authenticated using (true);

drop policy if exists "asset section assignments admin insert" on public.asset_section_assignments;
create policy "asset section assignments admin insert" on public.asset_section_assignments
  for insert to authenticated with check (public.is_app_admin());

drop policy if exists "asset section assignments admin delete" on public.asset_section_assignments;
create policy "asset section assignments admin delete" on public.asset_section_assignments
  for delete to authenticated using (public.is_app_admin());

grant select on public.asset_section_assignments to authenticated;
grant insert, delete on public.asset_section_assignments to authenticated;

insert into public.asset_section_assignments (asset_id, section, created_at)
select id, coalesce(nullif(btrim(section), ''), 'general'), coalesce(created_at, now())
from public.app_assets
on conflict (asset_id, section) do nothing;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public'
         and tablename = 'asset_section_assignments'
     ) then
    alter publication supabase_realtime add table public.asset_section_assignments;
  end if;
end $$;

commit;

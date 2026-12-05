create table if not exists public.server_megaphone_events (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 180),
  vip_level integer not null default 0 check (vip_level >= 0),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '12 seconds')
);
alter table public.server_megaphone_events enable row level security;
drop policy if exists server_megaphone_events_read on public.server_megaphone_events;
create policy server_megaphone_events_read on public.server_megaphone_events for select to authenticated using (true);
do $$ begin if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'server_megaphone_events') then alter publication supabase_realtime add table public.server_megaphone_events; end if; end $$;

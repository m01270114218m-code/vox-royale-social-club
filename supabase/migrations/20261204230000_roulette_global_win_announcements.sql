create table if not exists public.roulette_win_events (
  id uuid primary key default gen_random_uuid(),
  bet_id uuid not null unique references public.roulette_bets(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_name text not null default 'لاعب',
  avatar_url text not null default '',
  payout bigint not null check (payout > 0),
  created_at timestamptz not null default now()
);

alter table public.roulette_win_events enable row level security;
drop policy if exists "Authenticated users can read roulette win announcements" on public.roulette_win_events;
create policy "Authenticated users can read roulette win announcements"
  on public.roulette_win_events for select to authenticated using (true);
revoke all on public.roulette_win_events from anon;
grant select on public.roulette_win_events to authenticated;

create or replace function public.publish_roulette_win_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
begin
  if new.status = 'won' and old.status is distinct from new.status and coalesce(new.payout, 0) > 0 then
    insert into public.roulette_win_events (bet_id, user_id, user_name, avatar_url, payout)
    select new.id, p.id,
      coalesce(nullif(p.display_name, ''), nullif(p.name, ''), p.username, 'لاعب'),
      coalesce(nullif(p.avatar_url, ''), nullif(p.avatar, ''), ''),
      new.payout
    from public.profiles p
    where p.id = new.user_id
    on conflict (bet_id) do nothing;
  end if;
  return new;
end;
$function$;

drop trigger if exists roulette_bet_publish_win on public.roulette_bets;
create trigger roulette_bet_publish_win
  after update of status, payout on public.roulette_bets
  for each row execute function public.publish_roulette_win_event();

do $publication$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'roulette_win_events'
  ) then
    alter publication supabase_realtime add table public.roulette_win_events;
  end if;
end
$publication$;
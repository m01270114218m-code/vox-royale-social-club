-- Global announcements for positive Farm Wheel payouts.
create table if not exists public.farm_wheel_win_events (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null unique references public.farm_wheel_rounds(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_name text not null default 'لاعب',
  avatar_url text not null default '',
  outcome text not null,
  payout bigint not null check (payout > 0),
  created_at timestamptz not null default now()
);

alter table public.farm_wheel_win_events enable row level security;
drop policy if exists "Authenticated users can read farm wheel win announcements" on public.farm_wheel_win_events;
create policy "Authenticated users can read farm wheel win announcements"
  on public.farm_wheel_win_events for select to authenticated using (true);
revoke all on public.farm_wheel_win_events from anon;
grant select on public.farm_wheel_win_events to authenticated;

create or replace function public.publish_farm_wheel_win_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
begin
  if coalesce(new.payout, 0) > 0 then
    insert into public.farm_wheel_win_events (round_id, user_id, user_name, avatar_url, outcome, payout)
    select new.id, p.id,
      coalesce(nullif(p.display_name, ''), nullif(p.name, ''), p.username, 'لاعب'),
      coalesce(nullif(p.avatar_url, ''), nullif(p.avatar, ''), ''),
      new.outcome, new.payout
    from public.profiles p
    where p.id = new.user_id
    on conflict (round_id) do nothing;
  end if;
  return new;
end;
$function$;

drop trigger if exists farm_wheel_round_publish_win on public.farm_wheel_rounds;
create trigger farm_wheel_round_publish_win
  after insert on public.farm_wheel_rounds
  for each row execute function public.publish_farm_wheel_win_event();

do $publication$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'farm_wheel_win_events'
  ) then
    alter publication supabase_realtime add table public.farm_wheel_win_events;
  end if;
end
$publication$;

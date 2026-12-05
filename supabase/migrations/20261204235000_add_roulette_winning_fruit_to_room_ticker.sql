alter table public.roulette_win_events
  add column if not exists round_id uuid,
  add column if not exists outcome text;

create or replace function public.publish_roulette_win_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
begin
  if new.status = 'won'
     and old.status is distinct from new.status
     and coalesce(new.payout, 0) > 0 then
    insert into public.roulette_win_events (
      bet_id, user_id, user_name, avatar_url, payout, round_id, outcome
    )
    select
      new.id,
      p.id,
      coalesce(nullif(p.display_name, ''), nullif(p.name, ''), p.username, 'لاعب'),
      coalesce(nullif(p.avatar_url, ''), nullif(p.avatar, ''), ''),
      new.payout,
      new.round_id,
      new.selection
    from public.profiles p
    where p.id = new.user_id
    on conflict (bet_id) do update
      set round_id = excluded.round_id,
          outcome = excluded.outcome;
  end if;
  return new;
end;
$function$;

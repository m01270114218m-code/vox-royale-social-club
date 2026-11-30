-- Keep one active wearable per user and cosmetic slot.
-- Badges remain stackable; frame/entry/bubble/seat/sid/VIP are exclusive slots.
create or replace function public.enforce_single_equipped_cosmetic()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  if new.equipped is distinct from true then
    return new;
  end if;

  select c.kind into v_kind
  from public.app_catalog c
  where c.id = new.catalog_id;

  if v_kind not in ('frame','entry','bubble','seat','sid','vip') then
    return new;
  end if;

  -- Serialize concurrent equip/grant requests for the same user and slot.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':' || v_kind, 0));

  update public.user_items ui
     set equipped = false
   where ui.user_id = new.user_id
     and ui.equipped = true
     and ui.id is distinct from new.id
     and exists (
       select 1 from public.app_catalog c
       where c.id = ui.catalog_id and c.kind = v_kind
     );

  return new;
end;
$$;

revoke all on function public.enforce_single_equipped_cosmetic() from public, anon, authenticated;

drop trigger if exists user_items_single_equipped_cosmetic on public.user_items;
create trigger user_items_single_equipped_cosmetic
before insert or update of equipped, user_id, catalog_id
on public.user_items
for each row
execute function public.enforce_single_equipped_cosmetic();

-- Repair existing duplicates, keeping the most recently granted item.
with ranked as (
  select ui.id,
         row_number() over (
           partition by ui.user_id, c.kind
           order by ui.created_at desc nulls last, ui.id desc
         ) as rn
  from public.user_items ui
  join public.app_catalog c on c.id = ui.catalog_id
  where ui.equipped = true
    and (ui.expires_at is null or ui.expires_at > now())
    and c.kind in ('frame','entry','bubble','seat','sid','vip')
)
update public.user_items ui
   set equipped = false
  from ranked r
 where ui.id = r.id and r.rn > 1;

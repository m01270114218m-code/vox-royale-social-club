-- Allow users to remove an equipped cosmetic without losing ownership.
-- This complements the existing equip action and keeps profile/room cosmetics in sync.
do $$
declare
  v text;
  needle text := 'elsif action=''transfer'' then';
  replacement text := $branch$
elsif action='unequip' then
  select * into item
  from public.app_catalog
  where id=(payload->>'id')::uuid and enabled
  for update;
  if item.id is null or item.kind not in ('frame','entry','bubble','sid','seat','badge','vip') then
    raise exception 'العنصر غير متاح';
  end if;
  if not exists (
    select 1 from public.user_items ui
    where ui.user_id=actor and ui.catalog_id=item.id
      and (ui.expires_at is null or ui.expires_at>now())
  ) then
    raise exception 'العنصر غير مملوك أو انتهت صلاحيته';
  end if;
  update public.user_items
  set equipped=false
  where user_id=actor and catalog_id=item.id;
  if item.kind='vip' then
    update public.profiles set vip=0,vip_until=null,updated_at=now() where id=actor;
  elsif item.kind='sid' then
    update public.profiles set special_id=null,updated_at=now() where id=actor;
    update public.rooms
    set room_uid=(select uid from public.profiles where id=actor),updated_at=now()
    where owner_id=actor;
  end if;
$branch$ || needle;
begin
  v := pg_get_functiondef('public.app_action(text,jsonb)'::regprocedure);
  if position(needle in v)=0 then
    raise exception 'Could not locate transfer branch in app_action';
  end if;
  if position('action=''unequip''' in v)=0 then
    v := replace(v, needle, replacement);
    execute v;
  end if;
end $$;

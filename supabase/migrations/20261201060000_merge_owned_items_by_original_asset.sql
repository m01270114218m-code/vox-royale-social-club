create or replace function public.merge_owned_asset_item(
  p_user_id uuid,
  p_catalog_id uuid,
  p_days integer,
  p_equipped boolean default false
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_catalog public.app_catalog;
  v_primary public.user_items;
  v_has_permanent boolean := false;
  v_remaining interval := interval '0';
begin
  select * into v_catalog from public.app_catalog where id = p_catalog_id;
  if v_catalog.id is null then raise exception 'العنصر غير موجود'; end if;

  if v_catalog.asset_id is null or v_catalog.kind not in ('frame','entry','bubble','seat','vip') then
    insert into public.user_items(user_id,catalog_id,expires_at,equipped)
    values(p_user_id,p_catalog_id,case when coalesce(p_days,0)>0 then now()+make_interval(days=>p_days) else null end,p_equipped)
    on conflict(user_id,catalog_id) do update
      set expires_at=case
        when excluded.expires_at is null or public.user_items.expires_at is null then null
        else greatest(public.user_items.expires_at,now()) + (excluded.expires_at-now())
      end,
      equipped=excluded.equipped
    returning id into v_primary.id;
    return v_primary.id;
  end if;

  select ui.* into v_primary
  from public.user_items ui
  join public.app_catalog c on c.id=ui.catalog_id
  where ui.user_id=p_user_id
    and c.asset_id=v_catalog.asset_id
    and c.kind=v_catalog.kind
    and (v_catalog.kind <> 'vip' or c.rank=v_catalog.rank)
  order by (ui.catalog_id=p_catalog_id) desc, ui.created_at asc
  limit 1
  for update of ui;

  if v_primary.id is null then
    insert into public.user_items(user_id,catalog_id,expires_at,equipped)
    values(p_user_id,p_catalog_id,case when coalesce(p_days,0)>0 then now()+make_interval(days=>p_days) else null end,p_equipped)
    returning id into v_primary.id;
    return v_primary.id;
  end if;

  select coalesce(bool_or(ui.expires_at is null),false),
         coalesce(sum(greatest(ui.expires_at-now(),interval '0')),interval '0')
    into v_has_permanent,v_remaining
  from public.user_items ui
  join public.app_catalog c on c.id=ui.catalog_id
  where ui.user_id=p_user_id
    and c.asset_id=v_catalog.asset_id
    and c.kind=v_catalog.kind
    and (v_catalog.kind <> 'vip' or c.rank=v_catalog.rank);

  update public.user_items
  set catalog_id=p_catalog_id,
      expires_at=case
        when v_has_permanent or coalesce(p_days,0)<=0 then null
        else now()+v_remaining+make_interval(days=>p_days)
      end,
      equipped=p_equipped
  where id=v_primary.id;

  delete from public.user_items ui
  using public.app_catalog c
  where c.id=ui.catalog_id
    and ui.user_id=p_user_id
    and c.asset_id=v_catalog.asset_id
    and c.kind=v_catalog.kind
    and (v_catalog.kind <> 'vip' or c.rank=v_catalog.rank)
    and ui.id<>v_primary.id;

  return v_primary.id;
end;
$$;
revoke all on function public.merge_owned_asset_item(uuid,uuid,integer,boolean) from public, anon, authenticated;

do $migration$
declare
  fn text;
  buy_old text := $buy$insert into public.user_items(user_id,catalog_id,expires_at)
   values(actor,item.id,case when item.duration_days>0 then now()+make_interval(days=>item.duration_days) end)
   on conflict(user_id,catalog_id) do update
   set expires_at=case when excluded.expires_at is null or public.user_items.expires_at is null then null else greatest(public.user_items.expires_at,now()) + (excluded.expires_at-now()) end,equipped=false;$buy$;
  grant_old text := $grant$insert into public.user_items(user_id,catalog_id,expires_at,equipped) values(target,item.id,case when days>0 then now()+make_interval(days=>days) else null end,true) on conflict(user_id,catalog_id) do update set expires_at=case when excluded.expires_at is null or public.user_items.expires_at is null then null else greatest(public.user_items.expires_at,now()) + make_interval(days=>days) end,equipped=true;$grant$;
begin
  fn := pg_get_functiondef('public.app_action(text,jsonb)'::regprocedure);
  if position(buy_old in fn)=0 then raise exception 'Buy item insertion block not found; stopped safely'; end if;
  if position(grant_old in fn)=0 then raise exception 'Grant item insertion block not found; stopped safely'; end if;
  fn := replace(fn,buy_old,'perform public.merge_owned_asset_item(actor,item.id,item.duration_days,false);');
  fn := replace(fn,grant_old,'perform public.merge_owned_asset_item(target,item.id,days,true);');
  execute fn;
end
$migration$;

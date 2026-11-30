-- Stack repeated purchases/grants of the same catalog item by extending its existing duration.
do $migration$
declare
  fn text;
  old_buy_guard text := $old$   if exists(select 1 from public.user_items ui where ui.user_id=actor and ui.catalog_id=item.id
             and (ui.expires_at is null or ui.expires_at>now())) then
     raise exception 'العنصر مملوك بالفعل';
   end if;
$old$;
begin
  fn := pg_get_functiondef('public.app_action(text,jsonb)'::regprocedure);
  if position(old_buy_guard in fn) = 0 then
    raise exception 'Could not locate existing duplicate-purchase guard in app_action; migration stopped safely';
  end if;
  fn := replace(fn, old_buy_guard, '');
  fn := replace(fn,
    'set expires_at=excluded.expires_at,equipped=false;',
    'set expires_at=case when excluded.expires_at is null or public.user_items.expires_at is null then null else greatest(public.user_items.expires_at,now()) + (excluded.expires_at-now()) end,equipped=false;');
  fn := replace(fn,
    'set expires_at=excluded.expires_at,equipped=true;',
    'set expires_at=case when excluded.expires_at is null or public.user_items.expires_at is null then null else greatest(public.user_items.expires_at,now()) + make_interval(days=>days) end,equipped=true;');
  execute fn;
end
$migration$;

-- Admin-only account balance reset and targeted privilege/item revocation.
create or replace function public.admin_reset_all_app_coins()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  affected integer := 0;
begin
  if actor is null or not public.is_app_admin() then
    raise exception 'غير مصرح: هذه العملية لمسؤول التطبيق فقط';
  end if;

  update public.profiles
     set coins = 0,
         updated_at = now()
   where coalesce(coins, 0) <> 0;
  get diagnostics affected = row_count;

  perform public.write_audit(
    'admin_reset_all_app_coins',
    jsonb_build_object('affected_users', affected, 'balance_after', 0)::text,
    'all_users',
    'profiles'
  );

  return jsonb_build_object('ok', true, 'affected_users', affected, 'coins', 0);
end;
$$;

create or replace function public.admin_revoke_user_value(
  p_target_uid text,
  p_operation text,
  p_catalog_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  target uuid;
  affected integer := 0;
  item_name text;
begin
  if actor is null or not public.is_app_admin() then
    raise exception 'غير مصرح: هذه العملية لمسؤول التطبيق فقط';
  end if;
  if nullif(btrim(p_target_uid), '') is null then
    raise exception 'أدخل ID المستخدم';
  end if;

  select id into target
    from public.profiles
   where uid::text = btrim(p_target_uid)
      or public_id::text = btrim(p_target_uid)
      or special_id = btrim(p_target_uid)
   order by case when special_id = btrim(p_target_uid) then 0
                 when public_id::text = btrim(p_target_uid) then 1 else 2 end
   limit 1
   for update;

  if target is null then
    raise exception 'المستخدم غير موجود';
  end if;

  case p_operation
    when 'remove_coins' then
      update public.profiles set coins = 0, updated_at = now() where id = target;
    when 'remove_diamonds' then
      update public.profiles set diamonds = 0, updated_at = now() where id = target;
    when 'remove_popularity' then
      update public.profiles set gift_value = 0, updated_at = now() where id = target;
    when 'remove_vip' then
      update public.profiles set vip = 0, vip_until = null, updated_at = now() where id = target;
      delete from public.user_vips where user_id = target;
      delete from public.user_items ui
       using public.app_catalog c
       where ui.catalog_id = c.id and ui.user_id = target and c.kind = 'vip';
    when 'remove_item' then
      if p_catalog_id is null then raise exception 'اختر العنصر المطلوب سحبه'; end if;
      select name into item_name from public.app_catalog where id = p_catalog_id;
      if item_name is null then raise exception 'العنصر غير موجود في الكتالوج'; end if;
      delete from public.user_items where user_id = target and catalog_id = p_catalog_id;
      get diagnostics affected = row_count;
      if affected = 0 then raise exception 'هذا المستخدم لا يمتلك العنصر المحدد'; end if;
    else
      raise exception 'نوع السحب غير معروف';
  end case;

  perform public.write_audit(
    'admin_revoke_user_value',
    jsonb_build_object(
      'operation', p_operation,
      'catalog_id', p_catalog_id,
      'item_name', item_name
    )::text,
    target::text,
    'user'
  );

  return jsonb_build_object('ok', true, 'target_id', target, 'operation', p_operation, 'affected', affected);
end;
$$;

revoke all on function public.admin_reset_all_app_coins() from public, anon;
revoke all on function public.admin_revoke_user_value(text, text, uuid) from public, anon;
grant execute on function public.admin_reset_all_app_coins() to authenticated;
grant execute on function public.admin_revoke_user_value(text, text, uuid) to authenticated;

-- Finalize gift-bar behavior and add safe admin editing of the public numeric user ID.
-- Fixed gifts: no banner. Luxury gifts: use the existing lucky-bar artwork.
-- Lucky gifts: use the existing luxury-bar artwork and show return percentage inside that bar.
insert into public.app_settings(key,value)
values(
  'room_gift_bars',
  '{"static_banner":null,"luxury_banner":"lucky","lucky_banner":"luxury","lucky_enabled":true,"lucky_return_percent":30,"lucky_rtp":30,"bar_position":"top","show_static_name":false}'::jsonb
)
on conflict(key) do update
set value = public.app_settings.value || excluded.value,
    updated_at = now();

create or replace function public.admin_set_user_uid(p_user_id uuid, p_new_uid bigint)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  actor uuid := auth.uid();
  old_uid bigint;
begin
  if actor is null or not public.has_role(actor,'admin') then
    raise exception 'غير مسموح';
  end if;
  if p_user_id is null then raise exception 'المستخدم غير محدد'; end if;
  if p_new_uid is null or p_new_uid < 1 or p_new_uid > 9223372036854775807 then
    raise exception 'ID رقمي غير صحيح';
  end if;
  if exists(select 1 from public.profiles where uid=p_new_uid and id<>p_user_id) then
    raise exception 'هذا الـ ID مستخدم بالفعل';
  end if;

  select uid into old_uid from public.profiles where id=p_user_id for update;
  if old_uid is null then raise exception 'المستخدم غير موجود'; end if;

  update public.profiles
  set uid=p_new_uid, updated_at=now()
  where id=p_user_id;

  insert into public.admin_audit(actor,action,target)
  values(actor,'set_user_uid',p_user_id::text);

  return jsonb_build_object('ok',true,'old_uid',old_uid,'new_uid',p_new_uid);
end;
$$;

revoke all on function public.admin_set_user_uid(uuid,bigint) from public, anon;
grant execute on function public.admin_set_user_uid(uuid,bigint) to authenticated;

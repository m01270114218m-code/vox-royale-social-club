create table if not exists public.app_supervisor_permissions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  permissions jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
alter table public.app_supervisor_permissions enable row level security;
drop policy if exists app_supervisor_permissions_admin_manage on public.app_supervisor_permissions;
create policy app_supervisor_permissions_admin_manage on public.app_supervisor_permissions
for all to authenticated using (public.is_app_admin()) with check (public.is_app_admin());
drop policy if exists app_supervisor_permissions_self_read on public.app_supervisor_permissions;
create policy app_supervisor_permissions_self_read on public.app_supervisor_permissions
for select to authenticated using (user_id = auth.uid());

create or replace function public.get_my_supervisor_permissions()
returns jsonb language sql stable security definer set search_path=public
as $$
  select case when public.is_app_admin() then '{"admin":true}'::jsonb
    when public.has_role(auth.uid(),'supervisor') then coalesce((select permissions from public.app_supervisor_permissions where user_id=auth.uid()),'{}'::jsonb)
    else '{}'::jsonb end
$$;
grant execute on function public.get_my_supervisor_permissions() to authenticated;

create or replace function public.supervisor_send_item(p_target_uid text, p_catalog_id uuid, p_days integer default 0)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare actor uuid:=auth.uid(); target uuid; item public.app_catalog; perms jsonb;
begin
 if actor is null or not public.has_role(actor,'supervisor') then raise exception 'غير مصرح'; end if;
 select permissions into perms from public.app_supervisor_permissions where user_id=actor;
 if coalesce((perms->>'send_items')::boolean,false) is not true then raise exception 'ليست لديك صلاحية إرسال العناصر'; end if;
 select id into target from public.profiles where uid::text=p_target_uid or public_id::text=p_target_uid or special_id=p_target_uid limit 1;
 if target is null then raise exception 'المستخدم غير موجود'; end if;
 select * into item from public.app_catalog where id=p_catalog_id and enabled and kind in ('gift','frame','entry','bubble','seat','badge','vip','level') for update;
 if item.id is null then raise exception 'العنصر غير متاح للإرسال'; end if;
 if coalesce(p_days,0)<0 then raise exception 'مدة غير صحيحة'; end if;
 perform public.merge_owned_asset_item(target,item.id,coalesce(p_days,item.duration_days,0),true);
 return jsonb_build_object('ok',true,'target_id',target,'item_id',item.id);
end $$;
grant execute on function public.supervisor_send_item(text,uuid,integer) to authenticated;

create or replace function public.supervisor_send_notification(p_target_uid text, p_title text, p_body text, p_kind text default 'official', p_coins bigint default 0)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare actor uuid:=auth.uid(); target uuid; perms jsonb; amount bigint:=greatest(0,coalesce(p_coins,0));
begin
 if actor is null or not public.has_role(actor,'supervisor') then raise exception 'غير مصرح'; end if;
 select permissions into perms from public.app_supervisor_permissions where user_id=actor;
 if coalesce((perms->>'send_notifications')::boolean,false) is not true then raise exception 'ليست لديك صلاحية إرسال الرسائل'; end if;
 if amount>0 and coalesce((perms->>'send_coins')::boolean,false) is not true then raise exception 'ليست لديك صلاحية إرسال العملات'; end if;
 if nullif(p_target_uid,'') is not null then
   select id into target from public.profiles where uid::text=p_target_uid or public_id::text=p_target_uid or special_id=p_target_uid limit 1;
   if target is null then raise exception 'المستخدم غير موجود'; end if;
 elsif amount>0 then raise exception 'إرسال العملات يتطلب تحديد مستخدم'; end if;
 if p_kind not in ('notification','official','reward') then raise exception 'نوع الرسالة غير صحيح'; end if;
 if amount>0 then
   update public.profiles set coins=coins+amount where id=target;
   insert into public.coin_ledger(sender_id,recipient_id,amount,kind) values(actor,target,amount,'credit');
 end if;
 insert into public.app_notifications(user_id,title,body,kind,coins)
 values(target,left(coalesce(p_title,''),80),left(coalesce(p_body,''),600),p_kind,amount);
 return jsonb_build_object('ok',true);
end $$;
grant execute on function public.supervisor_send_notification(text,text,text,text,bigint) to authenticated;

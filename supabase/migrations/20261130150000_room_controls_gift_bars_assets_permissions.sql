-- Sada Chat room/media control expansion
alter table public.room_controls
  add column if not exists mic_count smallint not null default 8,
  add column if not exists gift_bar_position text not null default 'bottom',
  add column if not exists gift_bar_config jsonb not null default '{}'::jsonb;
alter table public.room_controls drop constraint if exists room_controls_mic_count_check;
alter table public.room_controls add constraint room_controls_mic_count_check check (mic_count between 1 and 20);

drop policy if exists room_controls_owner_manage on public.room_controls;
create policy room_controls_owner_manage on public.room_controls
for all to authenticated
using (exists (select 1 from public.rooms r where r.id=room_controls.room_id and r.owner_id=auth.uid()))
with check (exists (select 1 from public.rooms r where r.id=room_controls.room_id and r.owner_id=auth.uid()));

insert into public.room_seats(room_id,seat_number,seat_status)
select r.id,s.n,'available' from public.rooms r cross join generate_series(0,19) s(n)
where not exists(select 1 from public.room_seats rs where rs.room_id=r.id and rs.seat_number=s.n);

insert into public.app_settings(setting_key,key,value,is_public)
values('room_gift_bars','room_gift_bars',jsonb_build_object('static_banner','luxury','luxury_banner','lucky','lucky_rtp',30,'lucky_max_multiplier',500,'bar_position','top','show_static_name',false),true)
on conflict(setting_key) do update set value=public.app_settings.value||excluded.value,is_public=true,updated_at=now();

create table if not exists public.asset_presentation_controls(
 asset_id uuid primary key references public.app_assets(id) on delete cascade,
 display_scale numeric not null default 1 check(display_scale>0 and display_scale<=5),
 animation_speed numeric not null default 1 check(animation_speed>0 and animation_speed<=5),
 frame_size numeric not null default 1 check(frame_size>0 and frame_size<=5),
 entry_size numeric not null default 1 check(entry_size>0 and entry_size<=5),
 wave_size numeric not null default 1 check(wave_size>0 and wave_size<=5),
 transparent_color text,
 color_tolerance integer not null default 18 check(color_tolerance between 0 and 255),
 overlay_text text,
 overlay_x numeric not null default 50,
 overlay_y numeric not null default 50,
 overlay_scale numeric not null default 1,
 updated_by uuid,
 updated_at timestamptz not null default now()
);
alter table public.asset_presentation_controls enable row level security;
drop policy if exists asset_presentation_read on public.asset_presentation_controls;
create policy asset_presentation_read on public.asset_presentation_controls for select to authenticated using(true);
drop policy if exists asset_presentation_admin_write on public.asset_presentation_controls;
create policy asset_presentation_admin_write on public.asset_presentation_controls for all to authenticated using(public.is_app_admin()) with check(public.is_app_admin());

create table if not exists public.admin_section_permissions(
 admin_id uuid not null references public.profiles(id) on delete cascade,
 section_key text not null,
 can_view boolean not null default true,
 can_edit boolean not null default false,
 granted_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 revoked_at timestamptz,
 primary key(admin_id,section_key)
);
alter table public.admin_section_permissions enable row level security;
drop policy if exists admin_section_permissions_read on public.admin_section_permissions;
create policy admin_section_permissions_read on public.admin_section_permissions for select to authenticated using(admin_id=auth.uid() or public.is_app_admin());
drop policy if exists admin_section_permissions_manage on public.admin_section_permissions;
create policy admin_section_permissions_manage on public.admin_section_permissions for all to authenticated using(public.is_app_admin()) with check(public.is_app_admin());

-- Self-gifting is allowed; existing accounting and lucky rules remain unchanged.
create or replace function public.send_catalog_gift(p_catalog_id uuid,p_receiver_id uuid,p_room_id uuid,p_quantity integer default 1)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_sender uuid:=auth.uid(); v_price bigint; v_total bigint; v_name text; v_metadata jsonb; v_event_id uuid; v_lucky_x integer:=0; v_lucky_win bigint:=0; v_roll numeric;
begin
 if v_sender is null then raise exception 'سجل الدخول'; end if;
 if p_receiver_id is null or not exists(select 1 from public.profiles where id=p_receiver_id and not banned) then raise exception 'المستخدم غير موجود'; end if;
 if p_room_id is null then raise exception 'الغرفة غير محددة'; end if;
 if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=v_sender) then raise exception 'يجب أن تكون داخل الغرفة'; end if;
 if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=p_receiver_id) then raise exception 'المستخدم ليس موجودًا في هذه الغرفة'; end if;
 if p_quantity is null or p_quantity<1 or p_quantity>520 then raise exception 'كمية غير صحيحة'; end if;
 select c.price,c.name,c.metadata into v_price,v_name,v_metadata from public.app_catalog c join public.app_assets a on a.id=c.asset_id and a.is_active=true and nullif(a.path,'') is not null where c.id=p_catalog_id and c.kind='gift' and c.enabled for update of c;
 if not found then raise exception 'الهدية غير متاحة أو ملفها غير نشط'; end if;
 v_total:=v_price*p_quantity;
 update public.profiles set coins=coins-v_total,updated_at=now() where id=v_sender and coins>=v_total;
 if not found then raise exception 'رصيد غير كاف'; end if;
 update public.profiles set gift_value=coalesce(gift_value,0)+v_total,diamonds=coalesce(diamonds,0)+v_total,updated_at=now() where id=p_receiver_id and not banned;
 if not found then raise exception 'تعذر إضافة الهدية للمستخدم'; end if;
 if coalesce(v_metadata->>'type','')='lucky' then
  v_roll:=random()*100;
  v_lucky_x:=case when v_roll<0.02 then 500 when v_roll<0.32 then 50 when v_roll<2.32 then 10 when v_roll<5.32 then 5 when v_roll<10.32 then 2 when v_roll<30.32 then 1 else 0 end;
  v_lucky_win:=v_total*v_lucky_x;
  if v_lucky_win>0 then update public.profiles set coins=coins+v_lucky_win,updated_at=now() where id=v_sender; insert into public.coin_ledger(sender_id,recipient_id,amount,kind) values(v_sender,v_sender,v_lucky_win,'lucky_win'); end if;
 end if;
 insert into public.coin_ledger(sender_id,recipient_id,amount,kind) values(v_sender,p_receiver_id,v_total,'gift');
 insert into public.app_notifications(user_id,title,body,kind,coins,catalog_id) values(p_receiver_id,'هدية جديدة','أرسل لك مستخدم داخل الغرفة '||v_name||' ×'||p_quantity,'gift',0,p_catalog_id);
 insert into public.room_gift_events(room_id,sender_id,receiver_id,catalog_id,gift_name,quantity,total_price,metadata,lucky_multiplier,lucky_win) values(p_room_id,v_sender,p_receiver_id,p_catalog_id,v_name,p_quantity,v_total,coalesce(v_metadata,'{}'::jsonb),v_lucky_x,v_lucky_win) returning id into v_event_id;
 return jsonb_build_object('ok',true,'total',v_total,'receiver_id',p_receiver_id,'gift_name',v_name,'event_id',v_event_id,'lucky_multiplier',v_lucky_x,'lucky_win',v_lucky_win);
end;$function$;
revoke all on function public.send_catalog_gift(uuid,uuid,uuid,integer) from public,anon;
grant execute on function public.send_catalog_gift(uuid,uuid,uuid,integer) to authenticated;

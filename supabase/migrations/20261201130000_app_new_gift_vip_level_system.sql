-- app_new: real gift XP/level progression and VIP protection
alter table public.profiles add column if not exists gift_xp bigint not null default 0;

alter table public.profiles drop constraint if exists profiles_level_check;
alter table public.profiles add constraint profiles_level_check check (level between 1 and 100);

insert into public.app_settings(key,value)
values ('gift_level_system','{"max_level":100,"xp_per_level":10000}'::jsonb),
       ('vip_protection','{"min_vip":10}'::jsonb)
on conflict (key) do nothing;

create or replace function public.apply_gift_xp_level()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare step bigint := 10000; max_level integer := 100; gained bigint := greatest(0,coalesce(new.total_price,0)); cfg jsonb;
begin
  select coalesce(s.value,'{}'::jsonb) into cfg from public.app_settings s where s.key='gift_level_system' limit 1;
  step := greatest(1,coalesce((cfg->>'xp_per_level')::bigint,10000));
  max_level := greatest(1,least(100,coalesce((cfg->>'max_level')::integer,100)));
  update public.profiles
  set gift_xp=coalesce(gift_xp,0)+gained,
      level=greatest(1,least(max_level,1+floor((coalesce(gift_xp,0)+gained)::numeric/step)::integer)),
      updated_at=now()
  where id in (new.sender_id,new.receiver_id);
  return new;
end;
$$;

drop trigger if exists trg_room_gift_events_level on public.room_gift_events;
create trigger trg_room_gift_events_level after insert on public.room_gift_events
for each row execute function public.apply_gift_xp_level();

create or replace function public.moderate_room_ban(p_room_id uuid,p_user_id uuid,p_banned boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare actor uuid:=auth.uid(); owner_id uuid; target_vip integer:=0; target_vip_until timestamptz; protected_min integer:=10; cfg jsonb;
begin
  if actor is null or p_user_id is null or actor=p_user_id then raise exception 'طلب غير صالح'; end if;
  select r.owner_id into owner_id from public.rooms r where r.id=p_room_id;
  if owner_id is null then raise exception 'الغرفة غير موجودة'; end if;
  if actor<>owner_id
     and not exists(select 1 from public.user_roles ur where ur.user_id=actor and ur.role='admin')
     and not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=actor and m.role in ('admin','moderator','owner')) then
    raise exception 'ليس لديك صلاحية إدارة أعضاء الغرفة';
  end if;
  select coalesce(s.value,'{}'::jsonb) into cfg from public.app_settings s where s.key='vip_protection' limit 1;
  protected_min:=greatest(1,least(12,coalesce((cfg->>'min_vip')::integer,10)));
  select p.vip,p.vip_until into target_vip,target_vip_until from public.profiles p where p.id=p_user_id;
  if p_banned and not exists(select 1 from public.user_roles ur where ur.user_id=actor and ur.role='admin')
     and coalesce(target_vip,0)>=protected_min and (target_vip_until is null or target_vip_until>now()) then
    raise exception 'هذا المستخدم محمي بواسطة VIP ولا يمكن طرده';
  end if;
  if p_banned then
    insert into public.room_bans(room_id,user_id,banned_by) values(p_room_id,p_user_id,actor)
    on conflict(room_id,user_id) do update set banned_by=excluded.banned_by,created_at=now();
    update public.room_seats set user_id=null,seat_status='available',updated_at=now() where room_id=p_room_id and user_id=p_user_id;
    delete from public.room_members where room_id=p_room_id and user_id=p_user_id;
  else delete from public.room_bans where room_id=p_room_id and user_id=p_user_id;
  end if;
  return true;
end;
$$;

create or replace function public.set_room_seat(p_room_id uuid,p_seat_number integer,p_user_id uuid,p_seat_status text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid:=auth.uid(); owner_mode boolean; current_seat_user uuid; protected_user uuid; target_vip integer:=0; target_vip_until timestamptz; protected_min integer:=10; cfg jsonb; result_row public.room_seats;
begin
  if actor is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_room_id is null or p_seat_number is null or p_seat_number<0 or p_seat_number>19 then raise exception 'رقم المقعد غير صحيح'; end if;
  if p_seat_number>=coalesce((select rc.mic_count from public.room_controls rc where rc.room_id=p_room_id),8) then raise exception 'هذا المقعد غير مفعل في إعدادات الغرفة'; end if;
  if p_seat_status not in ('available','locked','occupied','muted') then raise exception 'حالة المقعد غير صحيحة'; end if;
  if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=actor) then raise exception 'يجب أن تكون داخل الغرفة'; end if;
  select exists(select 1 from public.rooms where id=p_room_id and owner_id=actor) into owner_mode;
  select rs.user_id into current_seat_user from public.room_seats rs where rs.room_id=p_room_id and rs.seat_number=p_seat_number for update;
  select coalesce(s.value,'{}'::jsonb) into cfg from public.app_settings s where s.key='vip_protection' limit 1;
  protected_min:=greatest(1,least(12,coalesce((cfg->>'min_vip')::integer,10)));
  protected_user:=case when p_user_id is not null then p_user_id when p_seat_status='available' and current_seat_user is not null then current_seat_user else null end;
  if protected_user is not null then
    select p.vip,p.vip_until into target_vip,target_vip_until from public.profiles p where p.id=protected_user;
    if protected_user<>actor and coalesce(target_vip,0)>=protected_min and (target_vip_until is null or target_vip_until>now())
       and not exists(select 1 from public.user_roles ur where ur.user_id=actor and ur.role='admin') then
      if p_seat_status='muted' then raise exception 'هذا المستخدم محمي بواسطة VIP ولا يمكن كتمه';
      elsif p_seat_status='available' then raise exception 'هذا المستخدم محمي بواسطة VIP ولا يمكن إنزاله من المايك'; end if;
    end if;
  end if;
  if p_user_id is not null then
    if p_user_id<>actor and not owner_mode then raise exception 'ليس لديك صلاحية تعيين مستخدم آخر'; end if;
    if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=p_user_id) then raise exception 'المستخدم ليس داخل الغرفة'; end if;
    if p_seat_status not in ('occupied','muted') then raise exception 'حالة المقعد لا تطابق المستخدم'; end if;
    if p_seat_status='muted' and not owner_mode then raise exception 'كتم المقعد من صلاحية مالك الغرفة'; end if;
    if exists(select 1 from public.room_seats where room_id=p_room_id and user_id=p_user_id and seat_number<>p_seat_number) then raise exception 'المستخدم يشغل مقعداً آخر'; end if;
    if current_seat_user is not null and current_seat_user<>actor and current_seat_user<>p_user_id and not owner_mode then raise exception 'المقعد مشغول'; end if;
    update public.room_seats set user_id=null,seat_status='available',updated_at=now() where room_id=p_room_id and user_id=p_user_id and seat_number<>p_seat_number;
  else
    if p_seat_status='locked' and not owner_mode then raise exception 'قفل المقاعد من صلاحية مالك الغرفة'; end if;
    if current_seat_user is not null and current_seat_user<>actor and not owner_mode then raise exception 'لا يمكنك إزالة مستخدم آخر من المقعد'; end if;
    if p_seat_status in ('muted','occupied') then raise exception 'المقعد يحتاج مستخدماً'; end if;
  end if;
  insert into public.room_seats(room_id,seat_number,user_id,seat_status,updated_at) values(p_room_id,p_seat_number,p_user_id,p_seat_status,now())
  on conflict(room_id,seat_number) do update set user_id=excluded.user_id,seat_status=excluded.seat_status,updated_at=now()
  returning * into result_row;
  return to_jsonb(result_row);
end;
$$;
revoke execute on function public.apply_gift_xp_level() from public,anon,authenticated;


insert into public.vip_packages(name,duration_days,price,currency,benefits,is_active)
select 'VIP'||g,30,g*30000,'coins',
jsonb_build_object('level',g,'frame',true,'entry_effect',g>=2,'bubble',g>=3,'special_id',g>=4,'seat',g>=5,'gift_bonus',least(50,g*5),'kick_protection',g>=10,'mute_protection',g>=10,'priority',g>=8),true
from generate_series(1,12) g
where not exists(select 1 from public.vip_packages p where p.name='VIP'||g);

create or replace function public.purchase_vip(p_level integer)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare actor uuid:=auth.uid(); pkg public.vip_packages; amount bigint; balance bigint; expiry timestamptz;
begin
  if actor is null then raise exception 'سجل الدخول أولاً'; end if;
  if p_level is null or p_level<1 or p_level>12 then raise exception 'مستوى VIP غير صحيح'; end if;
  select * into pkg from public.vip_packages where name='VIP'||p_level and is_active=true limit 1;
  if pkg.id is null then raise exception 'باقة VIP غير متاحة'; end if;
  amount:=pkg.price;
  expiry:=greatest(coalesce((select vip_until from public.profiles where id=actor),now()),now()) + make_interval(days=>pkg.duration_days);
  update public.profiles set coins=coins-amount,vip=p_level,vip_until=expiry,updated_at=now() where id=actor and coins>=amount returning coins into balance;
  if not found then raise exception 'رصيد غير كاف لشراء VIP'; end if;
  insert into public.user_vips(user_id,package_id,starts_at,expires_at) values(actor,pkg.id,now(),expiry)
  on conflict(user_id) do update set package_id=excluded.package_id,starts_at=excluded.starts_at,expires_at=excluded.expires_at;
  insert into public.coin_ledger(sender_id,recipient_id,amount,kind) values(actor,actor,amount,'vip_purchase');
  return jsonb_build_object('ok',true,'vip',p_level,'price',amount,'coins',balance,'vip_until',expiry,'benefits',pkg.benefits);
end;
$$;

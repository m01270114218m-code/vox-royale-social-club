-- Commercial room/gift polish: up to 20 seats, real gift progression to level 100,
-- lucky-bar sound, and stronger VIP moderation protection.
alter table public.lucky_gift_bar_config
  add column if not exists sound_asset_key text;

alter table public.profiles
  add column if not exists support_xp bigint not null default 0,
  add column if not exists total_gifts_received bigint not null default 0,
  add column if not exists total_gifts_value bigint not null default 0;

alter table public.rooms drop constraint if exists rooms_seat_count_check;
alter table public.rooms add constraint rooms_seat_count_check
  check (seat_count between 4 and 20);

create or replace function public.update_room(
  _room uuid, _name text, _description text, _category text, _is_private boolean,
  _cover_url text, _seat_count integer
) returns void
language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer := greatest(4, least(20, coalesce(_seat_count, 8)));
begin
  if not exists(select 1 from public.rooms where id=_room and owner_id=v_uid)
     and not public.is_admin(v_uid) then
    raise exception 'not allowed';
  end if;
  if length(trim(_name)) < 2 or length(_name) > 40 then raise exception 'bad name'; end if;

  update public.rooms
  set name=trim(_name),
      description=left(coalesce(_description,''),200),
      category=coalesce(nullif(_category,''),category),
      is_private=_is_private,
      cover_url=nullif(_cover_url,''),
      seat_count=v_count
  where id=_room;

  insert into public.room_seats(room_id,seat_index,is_locked,is_muted)
  select _room, s, false, false
  from generate_series(0,v_count-1) s
  on conflict (room_id,seat_index) do nothing;

  delete from public.room_seats
  where room_id=_room
    and seat_index >= v_count
    and user_id is null;
end;
$$;
revoke all on function public.update_room(uuid,text,text,text,boolean,text,integer) from public, anon;
grant execute on function public.update_room(uuid,text,text,text,boolean,text,integer) to authenticated;

-- Re-apply VIP protection at VIP 4+ and keep all moderation RPCs database-enforced.
create or replace function public.vip_has_moderation_protection(_level integer)
returns boolean
language sql immutable
as $$
  select coalesce(_level,0) >= 4
$$;

create or replace function public.send_gift(_room uuid,_receiver uuid,_gift uuid,_qty integer)
returns void
language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_price bigint;
  v_cost bigint;
  v_balance bigint;
  v_sender_xp bigint;
  v_receiver_support bigint;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if _qty is null or _qty < 1 or _qty > 100 then raise exception 'invalid quantity'; end if;
  if _receiver = v_uid then raise exception 'cannot gift yourself'; end if;
  if not exists(select 1 from public.room_members where room_id=_room and user_id=v_uid) then raise exception 'join room first'; end if;
  if not exists(select 1 from public.room_members where room_id=_room and user_id=_receiver) then raise exception 'receiver not in room'; end if;

  select price * _qty into v_cost from public.gifts where id=_gift and active=true;
  if v_cost is null then raise exception 'gift unavailable'; end if;

  select coins into v_balance from public.wallets where user_id=v_uid for update;
  if coalesce(v_balance,0) < v_cost then raise exception 'insufficient coins'; end if;

  update public.wallets set coins=coins-v_cost,updated_at=now() where user_id=v_uid;
  insert into public.wallets(user_id,coins,diamonds) values(_receiver,0,0)
  on conflict(user_id) do nothing;
  update public.wallets set diamonds=coalesce(diamonds,0)+v_cost,updated_at=now() where user_id=_receiver;

  insert into public.gift_transactions(gift_id,receiver_id,sender_id,room_id,quantity,total_price)
  values(_gift,_receiver,v_uid,_room,_qty,v_cost);

  update public.profiles
  set xp=least(2147483647::bigint,coalesce(xp,0)+v_cost),
      level=greatest(1,least(100,floor(sqrt((coalesce(xp,0)+v_cost)/100.0))+1))
  where id=v_uid
  returning xp into v_sender_xp;

  select coalesce(support_xp,0)+v_cost into v_receiver_support
  from public.profiles where id=_receiver for update;
  update public.profiles
  set support_xp=v_receiver_support,
      total_gifts_received=coalesce(total_gifts_received,0)+_qty,
      total_gifts_value=coalesce(total_gifts_value,0)+v_cost,
      level=greatest(1,least(100,floor(sqrt(v_receiver_support/1000.0))+1))
  where id=_receiver;

  insert into public.wallet_transactions(user_id,currency,amount,reason,ref_id)
  values(v_uid,'coins',-v_cost,'gift_sent',gen_random_uuid()),
        (_receiver,'diamonds',v_cost,'gift_received',gen_random_uuid());
end;
$$;
revoke all on function public.send_gift(uuid,uuid,uuid,integer) from public, anon;
grant execute on function public.send_gift(uuid,uuid,uuid,integer) to authenticated;

create or replace function public.send_lucky_gift(_gift uuid,_receiver uuid,_room uuid,_qty integer)
returns jsonb
language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_price bigint;
  v_cost bigint;
  v_balance bigint;
  v_chance numeric;
  v_min_reward bigint;
  v_max_reward bigint;
  v_won boolean;
  v_reward bigint := 0;
  v_name text;
  v_receiver_support bigint;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if _qty is null or _qty < 1 or _qty > 99 then raise exception 'invalid quantity'; end if;
  if not exists(select 1 from public.room_members where room_id=_room and user_id=v_uid) then raise exception 'join room first'; end if;
  if not exists(select 1 from public.room_members where room_id=_room and user_id=_receiver) then raise exception 'receiver not in room'; end if;

  select price,win_chance,min_reward,max_reward,name
  into v_price,v_chance,v_min_reward,v_max_reward,v_name
  from public.lucky_gifts where id=_gift and active=true;
  if v_price is null then raise exception 'lucky gift unavailable'; end if;

  v_cost := v_price*_qty;
  select coins into v_balance from public.wallets where user_id=v_uid for update;
  if coalesce(v_balance,0)<v_cost then raise exception 'insufficient coins'; end if;

  update public.wallets set coins=coins-v_cost,updated_at=now() where user_id=v_uid;
  v_won := random()*100 < v_chance;

  if v_won and v_max_reward>0 then
    v_reward := floor(v_min_reward+random()*(v_max_reward-v_min_reward+1));
  end if;

  insert into public.wallets(user_id,coins,diamonds) values(_receiver,0,0)
  on conflict(user_id) do nothing;

  if v_reward>0 then
    update public.wallets set coins=coins+v_reward,updated_at=now() where user_id=_receiver;
  end if;

  update public.profiles
  set xp=least(2147483647::bigint,coalesce(xp,0)+v_cost),
      level=greatest(1,least(100,floor(sqrt((coalesce(xp,0)+v_cost)/100.0))+1))
  where id=v_uid;

  select coalesce(support_xp,0)+v_cost into v_receiver_support from public.profiles where id=_receiver for update;
  update public.profiles
  set support_xp=v_receiver_support,
      total_gifts_received=coalesce(total_gifts_received,0)+_qty,
      total_gifts_value=coalesce(total_gifts_value,0)+v_cost,
      level=greatest(1,least(100,floor(sqrt(v_receiver_support/1000.0))+1))
  where id=_receiver;

  return jsonb_build_object('won',v_won,'reward',v_reward,'name',v_name);
end;
$$;
revoke all on function public.send_lucky_gift(uuid,uuid,uuid,integer) from public, anon;
grant execute on function public.send_lucky_gift(uuid,uuid,uuid,integer) to authenticated;

insert into public.vip_perks(code,name,description,min_level,icon,sort_order)
values
 ('special_id','ID مميز بلون VIP','لون وهوية ID مميزان تلقائياً حسب مستوى VIP',1,'id',25),
 ('vip_frame','إطار VIP','إطار VIP من مكتبة الأصول حسب المستوى',1,'image',35),
 ('vip_entry','دخولية VIP','تأثير دخول VIP عند دخول الغرفة',1,'sparkles',45),
 ('vip_bubble','فقاعة VIP','فقاعة دردشة VIP مرتبطة بالمستوى',2,'message',55),
 ('vip_sound_wave','موجة صوت VIP','مؤثر موجة صوتية للمستخدم على الميك',3,'sparkles',65),
 ('kick_protection','الحماية من الطرد','حماية قاعدة البيانات من الطرد للمستويات العليا',4,'shield',140),
 ('mute_protection','الحماية من الكتم','حماية قاعدة البيانات من كتم الصوت للمستويات العليا',4,'shield',170)
on conflict (code) do update set
  name=excluded.name, description=excluded.description, min_level=excluded.min_level,
  icon=excluded.icon, sort_order=excluded.sort_order;


create or replace function public.admin_upsert_lucky_gift_bar_config(
  _enabled boolean default true,
  _position text default 'top',
  _width_px integer default 330,
  _gift_size_px integer default 42,
  _show_name boolean default false,
  _asset_key text default null,
  _global_min_reward bigint default 10000
) returns void
language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
begin
  if auth.uid() is null or not public.is_admin(auth.uid()) then raise exception 'admin_required'; end if;
  if _position not in ('top','bottom','center') then raise exception 'invalid_position'; end if;
  if _width_px<220 or _width_px>700 or _gift_size_px<28 or _gift_size_px>120 then raise exception 'invalid_dimensions'; end if;
  if _global_min_reward<0 or _global_min_reward>1000000000 then raise exception 'invalid_global_reward'; end if;
  insert into public.lucky_gift_bar_config(id,enabled,position,duration_ms,width_px,gift_size_px,show_name,asset_key,global_min_reward)
  values(true,coalesce(_enabled,true),_position,2200,_width_px,_gift_size_px,coalesce(_show_name,false),nullif(btrim(_asset_key),''),_global_min_reward)
  on conflict(id) do update set
    enabled=excluded.enabled,position=excluded.position,duration_ms=2200,
    width_px=excluded.width_px,gift_size_px=excluded.gift_size_px,show_name=excluded.show_name,
    asset_key=excluded.asset_key,global_min_reward=excluded.global_min_reward,
    updated_at=now(),updated_by=auth.uid();
end;
$$;
revoke all on function public.admin_upsert_lucky_gift_bar_config(boolean,text,integer,integer,boolean,text,bigint) from public, anon;
grant execute on function public.admin_upsert_lucky_gift_bar_config(boolean,text,integer,integer,boolean,text,bigint) to authenticated;

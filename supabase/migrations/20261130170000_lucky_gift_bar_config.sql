-- Remap the existing room gift bars and make lucky behavior admin-configurable.
-- The UI keeps the same three existing tabs; only their existing content is remapped:
-- fixed -> luxury, luxury -> lucky, lucky -> fixed.
-- Lucky payout uses: gift value × selected multiplier × return_percent / 100.
insert into public.app_settings(key,value)
values(
  'room_gift_bars',
  '{"static_banner":"luxury","luxury_banner":"lucky","lucky_banner":"static","lucky_enabled":true,"lucky_chance_percent":30,"lucky_return_percent":30,"lucky_rtp":30,"lucky_multipliers":[1,2,5,10,50,500],"bar_position":"top","show_static_name":false}'::jsonb
)
on conflict(key) do update
set value=public.app_settings.value || excluded.value, updated_at=now();

create or replace function public.send_catalog_gift(p_catalog_id uuid, p_receiver_id uuid, p_room_id uuid, p_quantity integer default 1)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_sender uuid := auth.uid();
  v_price bigint; v_total bigint; v_name text; v_metadata jsonb; v_event_id uuid;
  v_lucky_x integer := 0; v_lucky_win bigint := 0; v_roll numeric;
  v_cfg jsonb := '{}'::jsonb; v_lucky_enabled boolean := true;
  v_lucky_chance numeric := 30; v_lucky_return numeric := 30; v_multipliers jsonb := '[1,2,5,10,50,500]'::jsonb;
  v_idx integer;
begin
  if v_sender is null then raise exception 'سجل الدخول'; end if;
  if p_receiver_id is null or not exists(select 1 from public.profiles where id=p_receiver_id and not banned) then raise exception 'المستخدم غير موجود'; end if;
  if p_room_id is null then raise exception 'الغرفة غير محددة'; end if;
  if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=v_sender) then raise exception 'يجب أن تكون داخل الغرفة'; end if;
  if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=p_receiver_id) then raise exception 'المستخدم ليس موجودًا في هذه الغرفة'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 520 then raise exception 'كمية غير صحيحة'; end if;

  select c.price,c.name,c.metadata into v_price,v_name,v_metadata
  from public.app_catalog c
  join public.app_assets a on a.id=c.asset_id and a.is_active=true and nullif(a.path,'') is not null
  where c.id=p_catalog_id and c.kind='gift' and c.enabled
  for update of c;
  if not found then raise exception 'الهدية غير متاحة أو ملفها غير نشط'; end if;
  if v_price < 0 then raise exception 'سعر الهدية غير صالح'; end if;

  select coalesce(s.value,'{}'::jsonb) into v_cfg
  from public.app_settings s where s.key='room_gift_bars' limit 1;
  v_lucky_enabled := coalesce((v_cfg->>'lucky_enabled')::boolean, true);
  v_lucky_chance := greatest(0, least(100, coalesce((v_cfg->>'lucky_chance_percent')::numeric, 30)));
  v_lucky_return := greatest(0, least(100, coalesce((v_cfg->>'lucky_return_percent')::numeric, coalesce((v_cfg->>'lucky_rtp')::numeric, 30))));
  if jsonb_typeof(v_cfg->'lucky_multipliers')='array' and jsonb_array_length(v_cfg->'lucky_multipliers') > 0 then
    v_multipliers := v_cfg->'lucky_multipliers';
  end if;

  v_total := v_price*p_quantity;
  update public.profiles set coins=coins-v_total,updated_at=now() where id=v_sender and coins>=v_total;
  if not found then raise exception 'رصيد غير كاف'; end if;

  update public.profiles
  set gift_value=coalesce(gift_value,0)+v_total,diamonds=coalesce(diamonds,0)+v_total,updated_at=now()
  where id=p_receiver_id and not banned;
  if not found then raise exception 'تعذر إضافة الهدية للمستخدم'; end if;

  if coalesce(v_metadata->>'type','')='lucky' and v_lucky_enabled then
    v_roll:=random()*100;
    if v_roll < v_lucky_chance then
      v_idx := floor(random()*jsonb_array_length(v_multipliers))::integer;
      v_lucky_x := greatest(1, least(500, coalesce((v_multipliers->v_idx)::text::integer, 1)));
      v_lucky_win := round(v_total * v_lucky_x * v_lucky_return / 100.0);
      if v_lucky_win>0 then
        update public.profiles set coins=coins+v_lucky_win,updated_at=now() where id=v_sender;
        insert into public.coin_ledger(sender_id,recipient_id,amount,kind) values(v_sender,v_sender,v_lucky_win,'lucky_win');
      end if;
    end if;
  end if;

  insert into public.coin_ledger(sender_id,recipient_id,amount,kind) values(v_sender,p_receiver_id,v_total,'gift');
  insert into public.app_notifications(user_id,title,body,kind,coins,catalog_id)
  values(p_receiver_id,'هدية جديدة','أرسل لك مستخدم داخل الغرفة '||v_name||' ×'||p_quantity,'gift',0,p_catalog_id);
  insert into public.room_gift_events(room_id,sender_id,receiver_id,catalog_id,gift_name,quantity,total_price,metadata,lucky_multiplier,lucky_win)
  values(
    p_room_id,v_sender,p_receiver_id,p_catalog_id,v_name,p_quantity,v_total,
    coalesce(v_metadata,'{}'::jsonb)||jsonb_build_object(
      'lucky_enabled',v_lucky_enabled,
      'lucky_chance_percent',v_lucky_chance,
      'lucky_return_percent',v_lucky_return
    ),
    v_lucky_x,v_lucky_win
  )
  returning id into v_event_id;

  return jsonb_build_object(
    'ok',true,'total',v_total,'receiver_id',p_receiver_id,'gift_name',v_name,'event_id',v_event_id,
    'lucky_multiplier',v_lucky_x,'lucky_win',v_lucky_win,
    'lucky_enabled',v_lucky_enabled,'lucky_chance_percent',v_lucky_chance,'lucky_return_percent',v_lucky_return
  );
end;
$function$;

revoke all on function public.send_catalog_gift(uuid,uuid,uuid,integer) from public,anon;
grant execute on function public.send_catalog_gift(uuid,uuid,uuid,integer) to authenticated;

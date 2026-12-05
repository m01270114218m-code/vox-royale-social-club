create or replace function public.claim_daily_reward()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_day integer;
  v_last timestamptz;
  v_config jsonb;
  v_reward jsonb;
  v_coins bigint := 0;
  v_vip integer := 0;
  v_vip_days integer := 1;
  v_frame uuid;
  v_entry uuid;
  v_item public.app_catalog;
begin
  if v_user is null then raise exception 'سجّل الدخول أولاً'; end if;
  if exists(select 1 from public.profiles where id=v_user and banned) then raise exception 'الحساب محظور'; end if;
  select daily_day,daily_at into v_day,v_last from public.profiles where id=v_user for update;
  if not found then raise exception 'الحساب غير موجود'; end if;
  if v_last is not null and now() < v_last + interval '24 hours' then raise exception 'استلمت مكافأة اليوم، عد بعد 24 ساعة'; end if;
  if v_last is null or now() > v_last + interval '48 hours' or v_day >= 7 then v_day := 1; else v_day := v_day + 1; end if;
  select coalesce(s.value, '{}'::jsonb) into v_config from public.app_settings s where coalesce(s.setting_key,s.key)='daily_rewards' order by s.updated_at desc limit 1;
  v_reward := coalesce(v_config->'days'->(v_day-1), '{}'::jsonb);
  v_coins := greatest(0,least(100000000,coalesce((v_reward->>'coins')::bigint,0)));
  v_vip := greatest(0,least(6,coalesce((v_reward->>'vip')::integer,0)));
  v_vip_days := greatest(1,least(365,coalesce((v_reward->>'vip_days')::integer,1)));
  v_frame := nullif(v_reward->>'frame_id','')::uuid;
  v_entry := nullif(v_reward->>'entry_id','')::uuid;
  if v_frame is not null then
    select * into v_item from public.app_catalog where id=v_frame and kind='frame' and enabled;
    if v_item.id is null then raise exception 'إطار مكافأة اليوم غير متاح'; end if;
    perform public.merge_owned_asset_item(v_user,v_frame,coalesce(v_item.duration_days,0),false);
  end if;
  if v_entry is not null then
    select * into v_item from public.app_catalog where id=v_entry and kind='entry' and enabled;
    if v_item.id is null then raise exception 'دخولية مكافأة اليوم غير متاحة'; end if;
    perform public.merge_owned_asset_item(v_user,v_entry,coalesce(v_item.duration_days,0),false);
  end if;
  update public.profiles set daily_day=v_day,daily_at=now(),coins=coins+v_coins,
    vip=case when v_vip>vip then v_vip else vip end,
    vip_until=case when v_vip>vip then now()+make_interval(days=>v_vip_days)
      when v_vip=vip and v_vip>0 then greatest(coalesce(vip_until,now()),now())+make_interval(days=>v_vip_days)
      else vip_until end where id=v_user;
  if v_coins>0 then insert into public.coin_ledger(sender_id,recipient_id,amount,kind) values(v_user,v_user,v_coins,'daily'); end if;
  insert into public.app_notifications(user_id,title,body,kind,coins)
  values(v_user,'مكافأة الدخول اليومي',concat_ws(' + ',
    case when v_vip>0 then 'VIP '||v_vip||' لمدة '||v_vip_days||' يوم' end,
    case when v_coins>0 then v_coins||' عملة' end,
    case when v_frame is not null then 'إطار' end,
    case when v_entry is not null then 'دخولية' end),'reward',v_coins);
  return jsonb_build_object('ok',true,'day',v_day,'coins',v_coins,'vip',v_vip,'vip_days',v_vip_days,'frame_id',v_frame,'entry_id',v_entry);
end;
$$;
revoke all on function public.claim_daily_reward() from public;
grant execute on function public.claim_daily_reward() to authenticated;
insert into public.app_settings(key,setting_key,value,is_public)
values('daily_rewards','daily_rewards','{"days":[{"coins":15000,"vip":0,"vip_days":1},{"coins":20000,"vip":0,"vip_days":1},{"coins":0,"vip":2,"vip_days":1},{"coins":0,"vip":3,"vip_days":1},{"coins":15000,"vip":3,"vip_days":1},{"coins":0,"vip":5,"vip_days":1},{"coins":20000,"vip":5,"vip_days":1}]}'::jsonb,true)
on conflict (key) do nothing;

-- Make the purchase amount and subscription duration independently configurable for each VIP level.
create or replace function public.purchase_vip(p_level integer)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
 actor uuid:=auth.uid();
 pkg public.vip_packages;
 tier_cfg jsonb:='{}';
 tiers_cfg jsonb:='{}';
 amount bigint;
 tier_days integer;
 balance bigint;
 expiry timestamptz;
begin
 if actor is null then raise exception 'سجل الدخول أولاً'; end if;
 if p_level is null or p_level<1 or p_level>12 then raise exception 'مستوى VIP غير صحيح'; end if;
 select * into pkg from public.vip_packages where name='VIP'||p_level and is_active=true limit 1;
 if pkg.id is null then raise exception 'باقة VIP غير متاحة'; end if;
 select coalesce(s.value,'{}'::jsonb) into tiers_cfg from public.app_settings s where s.key='vip_tiers' limit 1;
 tier_cfg:=coalesce(tiers_cfg->'tiers'->(p_level::text),'{}'::jsonb);
 amount:=greatest(0,coalesce(nullif(tier_cfg->>'price_coins','')::bigint,pkg.price));
 tier_days:=greatest(1,least(3650,coalesce(nullif(tier_cfg->>'duration_days','')::integer,pkg.duration_days)));
 expiry:=greatest(coalesce((select vip_until from public.profiles where id=actor),now()),now()) + make_interval(days=>tier_days);
 update public.profiles set coins=coins-amount,vip=p_level,vip_until=expiry,updated_at=now() where id=actor and coins>=amount returning coins into balance;
 if not found then raise exception 'رصيد غير كاف لشراء VIP'; end if;
 insert into public.user_vips(user_id,package_id,starts_at,expires_at) values(actor,pkg.id,now(),expiry)
 on conflict(user_id) do update set package_id=excluded.package_id,starts_at=excluded.starts_at,expires_at=excluded.expires_at;
 insert into public.coin_ledger(sender_id,recipient_id,amount,kind) values(actor,actor,amount,'vip_purchase');
 return jsonb_build_object('ok',true,'vip',p_level,'price',amount,'coins',balance,'vip_until',expiry,'duration_days',tier_days,'benefits',pkg.benefits || tier_cfg);
end;
$$;
grant execute on function public.purchase_vip(integer) to authenticated;

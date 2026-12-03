create or replace function private.grant_daily_login_gift()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_cfg jsonb := '{}'::jsonb;
  v_catalog_id uuid;
  v_quantity integer := 1;
  v_gift_name text;
begin
  if new.daily_at is null or new.daily_at is not distinct from old.daily_at then return new; end if;
  select coalesce(s.value,'{}'::jsonb) into v_cfg from public.app_settings s where s.key='daily_reward_gift' limit 1;
  if not coalesce((v_cfg->>'enabled')::boolean,false) then return new; end if;
  if coalesce(v_cfg->>'catalog_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return new; end if;
  v_catalog_id := (v_cfg->>'catalog_id')::uuid;
  v_quantity := greatest(1,least(100,coalesce((v_cfg->>'quantity')::integer,1)));
  select c.name into v_gift_name from public.app_catalog c join public.app_assets a on a.id=c.asset_id and a.is_active=true
  where c.id=v_catalog_id and c.kind='gift' and c.enabled=true limit 1;
  if v_gift_name is null then return new; end if;
  insert into public.user_items(user_id,catalog_id,equipped,expires_at,quantity) values(new.id,v_catalog_id,false,null,v_quantity)
  on conflict(user_id,catalog_id) do update set quantity=public.user_items.quantity+excluded.quantity;
  insert into public.app_notifications(user_id,title,body,kind,coins,catalog_id)
  values(new.id,'مكافأة الدخول اليومية','حصلت على '||v_gift_name||' ×'||v_quantity||' وأُضيفت إلى حقيبتك','gift',0,v_catalog_id);
  return new;
end;
$$;
revoke all on function private.grant_daily_login_gift() from public,anon,authenticated;
drop trigger if exists grant_daily_login_gift_after_claim on public.profiles;
create trigger grant_daily_login_gift_after_claim after update of daily_at on public.profiles
for each row execute function private.grant_daily_login_gift();
-- Regenerate the public ID when an administrator changes the VIP level.
-- purchase_vip has its own transactional generator, so its update is explicitly
-- marked to prevent the profile trigger from consuming a second serial.

create or replace function private.assign_unique_vip_special_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_root jsonb := '{}'::jsonb;
  v_global jsonb := '{}'::jsonb;
  v_tier jsonb := '{}'::jsonb;
  v_prefix text;
  v_suffix text;
  v_digits integer;
  v_start bigint;
  v_serial bigint;
  candidate text;
  force_id boolean;
begin
  if coalesce(new.vip, 0) < 1
     or new.vip > 6
     or (new.vip_until is not null and new.vip_until <= now()) then
    return new;
  end if;

  -- Renewals and expiry-only changes keep the current ID.
  if tg_op = 'UPDATE' and old.vip is not distinct from new.vip then
    return new;
  end if;

  -- purchase_vip assigns its ID itself and returns it in its RPC response.
  if coalesce(current_setting('app.vip_purchase_rpc', true), '') = 'on' then
    return new;
  end if;

  select coalesce(s.value, '{}'::jsonb)
    into v_root
    from public.app_settings s
   where s.key = 'vip_tiers'
   limit 1;

  select coalesce(s.value, '{}'::jsonb)
    into v_global
    from public.app_settings s
   where s.key = 'vip_protection'
   limit 1;

  v_tier := coalesce(v_root -> 'tiers' -> (new.vip::text), '{}'::jsonb);
  force_id := coalesce((v_tier ->> 'force_special_id')::boolean,
                       (v_global ->> 'force_special_id')::boolean,
                       true);
  if not force_id then
    return new;
  end if;

  v_prefix := left(coalesce(v_tier ->> 'vip_id_prefix', ''), 18);
  v_suffix := left(coalesce(v_tier ->> 'vip_id_suffix', ''), 12);
  v_digits := greatest(4, least(18, coalesce((v_tier ->> 'vip_id_digits')::integer, 6)));
  v_start := greatest(1, coalesce(nullif(v_tier ->> 'vip_id_start', '')::bigint, 1));

  perform pg_advisory_xact_lock(hashtext('vip-special-id-global'));
  loop
    insert into private.vip_special_id_counters(vip_level, next_value)
    values (new.vip, v_start)
    on conflict (vip_level) do update
      set next_value = private.vip_special_id_counters.next_value + 1,
          updated_at = now()
    returning next_value into v_serial;

    candidate :=
      replace(v_prefix, '{level}', new.vip::text)
      || lpad(v_serial::text, v_digits, '0')
      || replace(v_suffix, '{level}', new.vip::text);

    exit when not exists (
      select 1
        from public.profiles p
       where p.id <> new.id
         and (
           lower(btrim(coalesce(nullif(p.special_id, ''), p.uid::text))) = lower(candidate)
           or lower(btrim(coalesce(p.special_id, ''))) = lower(candidate)
           or p.uid::text = candidate
         )
    );
  end loop;

  update public.profiles
     set special_id = candidate,
         updated_at = now()
   where id = new.id;

  return new;
end;
$function$;

revoke all on function private.assign_unique_vip_special_id() from public, anon, authenticated;

do $migration$
declare
  definition text;
  old_update text := 'update public.profiles set coins=coins-price,vip=p_level,';
  new_update text := 'perform set_config(''app.vip_purchase_rpc'',''on'',true); update public.profiles set coins=coins-price,vip=p_level,';
begin
  definition := pg_get_functiondef('public.purchase_vip(integer)'::regprocedure);
  if position(new_update in definition) > 0 then
    return;
  end if;
  if position(old_update in definition) = 0 then
    raise exception 'Could not locate purchase_vip profile update';
  end if;
  execute replace(definition, old_update, new_update);
end;
$migration$;

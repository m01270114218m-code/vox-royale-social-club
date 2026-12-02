create table if not exists private.vip_special_id_counters (
  vip_level integer primary key check (vip_level between 1 and 12),
  next_value bigint not null check (next_value > 0),
  updated_at timestamptz not null default now()
);
revoke all on table private.vip_special_id_counters from public, anon, authenticated;

create or replace function private.assign_unique_vip_special_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_root jsonb := '{}'::jsonb;
  v_tier jsonb := '{}'::jsonb;
  v_prefix text;
  v_suffix text;
  v_digits integer;
  v_start bigint;
  v_serial bigint;
  candidate text;
begin
  if coalesce(new.vip, 0) < 1
     or new.vip > 12
     or (new.vip_until is not null and new.vip_until <= now())
     or nullif(btrim(new.special_id), '') is not null then
    return new;
  end if;

  select coalesce(s.value, '{}'::jsonb)
    into v_root
    from public.app_settings s
   where s.key = 'vip_tiers'
   limit 1;

  v_tier := coalesce(v_root -> 'tiers' -> (new.vip::text), '{}'::jsonb);
  v_prefix := left(coalesce(v_tier ->> 'vip_id_prefix', 'VIP{level}-'), 18);
  v_suffix := left(coalesce(v_tier ->> 'vip_id_suffix', ''), 12);
  v_digits := greatest(4, least(18, coalesce((v_tier ->> 'vip_id_digits')::integer, 6)));
  v_start := greatest(1, coalesce(nullif(v_tier ->> 'vip_id_start', '')::bigint, nextval('private.vip_special_id_seq'::regclass)));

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
      select 1 from public.profiles p
       where lower(btrim(p.special_id)) = lower(candidate)
    );
  end loop;

  update public.profiles
     set special_id = candidate
   where id = new.id
     and (special_id is null or btrim(special_id) = '');

  return new;
end;
$$;

revoke all on function private.assign_unique_vip_special_id() from public, anon, authenticated;

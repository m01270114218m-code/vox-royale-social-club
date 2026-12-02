-- Give each VIP tier its own display format while sharing one monotonic,
-- collision-safe serial across all VIP levels.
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
  v_serial bigint;
  candidate text;
begin
  if coalesce(new.vip, 0) < 1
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
  v_prefix := left(coalesce(nullif(v_tier ->> 'vip_id_prefix', ''), 'VIP{level}-'), 18);
  v_suffix := left(coalesce(v_tier ->> 'vip_id_suffix', ''), 12);
  v_digits := greatest(4, least(12, coalesce((v_tier ->> 'vip_id_digits')::integer, 6)));

  loop
    v_serial := nextval('private.vip_special_id_seq'::regclass);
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

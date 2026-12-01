create sequence if not exists private.vip_special_id_seq
  as bigint start with 80000000 increment by 1 minvalue 80000000 maxvalue 99999999 no cycle;

create unique index if not exists profiles_special_id_unique
  on public.profiles (lower(btrim(special_id)))
  where special_id is not null and btrim(special_id) <> '';

create or replace function private.assign_unique_vip_special_id()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare candidate text;
begin
  if coalesce(new.vip, 0) < 1
     or (new.vip_until is not null and new.vip_until <= now())
     or nullif(btrim(new.special_id), '') is not null then
    return new;
  end if;
  loop
    candidate := nextval('private.vip_special_id_seq'::regclass)::text;
    exit when not exists (select 1 from public.profiles p where lower(btrim(p.special_id)) = lower(candidate));
  end loop;
  update public.profiles set special_id = candidate
  where id = new.id and (special_id is null or btrim(special_id) = '');
  return new;
end;
$$;

revoke all on function private.assign_unique_vip_special_id() from public, anon, authenticated;
drop trigger if exists profiles_assign_unique_vip_special_id on public.profiles;
create trigger profiles_assign_unique_vip_special_id
after insert or update of vip, vip_until on public.profiles
for each row execute function private.assign_unique_vip_special_id();

do $$
declare target record; candidate text;
begin
  for target in select id from public.profiles
    where vip > 0 and (vip_until is null or vip_until > now())
      and (special_id is null or btrim(special_id) = '')
    order by created_at, id
  loop
    loop
      candidate := nextval('private.vip_special_id_seq'::regclass)::text;
      exit when not exists (select 1 from public.profiles p where lower(btrim(p.special_id)) = lower(candidate));
    end loop;
    update public.profiles set special_id = candidate where id = target.id;
  end loop;
end $$;

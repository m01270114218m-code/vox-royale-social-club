create or replace function private.refresh_active_vip_entitlements()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.key = 'vip_tiers' then
    update public.profiles p
       set vip = p.vip, vip_until = p.vip_until
     where p.vip between 1 and 12
       and (p.vip_until is null or p.vip_until > now());
  end if;
  return new;
end;
$$;
revoke all on function private.refresh_active_vip_entitlements() from public, anon, authenticated;

drop trigger if exists refresh_active_vip_entitlements on public.app_settings;
create trigger refresh_active_vip_entitlements
after insert or update of value on public.app_settings
for each row when (new.key = 'vip_tiers')
execute function private.refresh_active_vip_entitlements();

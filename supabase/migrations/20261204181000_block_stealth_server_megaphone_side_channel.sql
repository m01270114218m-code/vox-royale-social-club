create or replace function private.reject_stealth_server_megaphone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_user_stealth(new.sender_id) then
    raise exception 'لا يمكن استخدام بوق الخادم أثناء تفعيل الجلسة الغامضة';
  end if;
  return new;
end;
$$;
revoke all on function private.reject_stealth_server_megaphone() from public, anon, authenticated;
drop trigger if exists reject_stealth_server_megaphone on public.server_megaphone_events;
create trigger reject_stealth_server_megaphone
before insert on public.server_megaphone_events
for each row execute function private.reject_stealth_server_megaphone();

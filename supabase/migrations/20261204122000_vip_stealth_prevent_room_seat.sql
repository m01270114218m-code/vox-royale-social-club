create or replace function private.prevent_stealth_room_seat()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is not null and private.is_user_stealth(new.user_id) then
    raise exception 'أوقف الجلسة الغامضة قبل الصعود على المايك';
  end if;
  return new;
end;
$$;
revoke all on function private.prevent_stealth_room_seat() from public,anon,authenticated;
drop trigger if exists prevent_stealth_room_seat on public.room_seats;
create trigger prevent_stealth_room_seat before insert or update of user_id on public.room_seats
for each row execute function private.prevent_stealth_room_seat();
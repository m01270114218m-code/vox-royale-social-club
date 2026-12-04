create or replace function private.broadcast_stealth_presence_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  active_now boolean;
  room_row record;
begin
  if tg_op = 'UPDATE'
     and coalesce(old.settings->>'stealth_session','false') is not distinct from coalesce(new.settings->>'stealth_session','false')
     and coalesce(old.settings->>'stealth_session_until','') is not distinct from coalesce(new.settings->>'stealth_session_until','') then
    return new;
  end if;
  active_now := coalesce((new.settings->>'stealth_session')::boolean,false)
    and nullif(new.settings->>'stealth_session_until','') is not null
    and (new.settings->>'stealth_session_until')::timestamptz > now();
  for room_row in select rm.room_id from public.room_members rm where rm.user_id=new.user_id loop
    perform realtime.send(
      jsonb_build_object('user_id',new.user_id,'stealth',active_now),
      'stealth',
      'room-activity:' || room_row.room_id::text,
      true
    );
  end loop;
  return new;
end;
$$;
revoke all on function private.broadcast_stealth_presence_change() from public, anon, authenticated;
drop trigger if exists broadcast_stealth_presence_change on public.user_settings;
create trigger broadcast_stealth_presence_change
after insert or update of settings on public.user_settings
for each row execute function private.broadcast_stealth_presence_change();
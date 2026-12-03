create or replace function private.reject_private_message_for_vip_privacy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receiver uuid;
  v_settings jsonb := '{}'::jsonb;
  v_vip integer := 0;
  v_vip_until timestamptz;
  v_tier jsonb := '{}'::jsonb;
begin
  select m.user_id into v_receiver
  from public.private_conversation_members m
  where m.conversation_id = new.conversation_id and m.user_id <> new.sender_id
  limit 1;
  if v_receiver is null then return new; end if;

  select coalesce(us.settings, '{}'::jsonb) into v_settings
  from public.user_settings us where us.user_id = v_receiver;
  if not coalesce((v_settings ->> 'reject_stranger_messages')::boolean, false) then return new; end if;

  select p.vip, p.vip_until into v_vip, v_vip_until
  from public.profiles p where p.id = v_receiver;
  if coalesce(v_vip, 0) <= 0 or v_vip_until is null or v_vip_until <= now() then return new; end if;

  select coalesce(s.value -> 'tiers' -> v_vip::text, '{}'::jsonb) into v_tier
  from public.app_settings s where s.key = 'vip_tiers' limit 1;
  if coalesce((v_tier -> 'privileges' ->> 'block_stranger_calls')::boolean, false) then
    raise exception 'هذا المستخدم فعّل رفض الرسائل من الآخرين';
  end if;
  return new;
end;
$$;

revoke all on function private.reject_private_message_for_vip_privacy() from public, anon, authenticated;
drop trigger if exists reject_private_message_for_vip_privacy on public.private_messages;
create trigger reject_private_message_for_vip_privacy
before insert on public.private_messages
for each row execute function private.reject_private_message_for_vip_privacy();
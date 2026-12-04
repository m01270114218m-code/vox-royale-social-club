-- Fix the mic RPC's permission boundary: it is SECURITY DEFINER with explicit caller and room-seat checks.
create or replace function public.set_room_seat_mic(p_room_id uuid, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  result_row public.room_seats;
begin
  if actor is null then raise exception 'سجّل الدخول أولاً'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and user_id = actor) then
    raise exception 'يجب أن تكون داخل الغرفة';
  end if;
  if p_enabled and private.is_user_stealth(actor) then
    perform private.end_stealth_for_activity(actor);
  end if;
  update public.room_seats
     set mic_enabled = p_enabled, updated_at = now()
   where room_id = p_room_id and user_id = actor and seat_status = 'occupied'
  returning * into result_row;
  if result_row.id is null then
    if p_enabled and exists (select 1 from public.room_seats where room_id = p_room_id and user_id = actor and seat_status = 'muted') then
      raise exception 'المايك مكتوم من مشرف الغرفة';
    end if;
    raise exception 'اصعد على مقعد أولاً لتشغيل المايك';
  end if;
  return to_jsonb(result_row);
end;
$function$;
revoke all on function public.set_room_seat_mic(uuid,boolean) from public, anon;
grant execute on function public.set_room_seat_mic(uuid,boolean) to authenticated;

-- Admin-configurable megaphone duration.
create or replace function public.send_server_megaphone(p_message text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sender uuid := auth.uid();
  v_message text := left(trim(coalesce(p_message,'')),180);
  v_vip integer := 0;
  v_until timestamptz;
  v_tier jsonb := '{}'::jsonb;
  v_privileges jsonb := '{}'::jsonb;
  v_limit integer := 0;
  v_used integer := 0;
  v_event public.server_megaphone_events;
  v_display jsonb := '{}'::jsonb;
  v_duration integer := 12;
  v_duration_raw text;
begin
  if v_sender is null then raise exception 'سجّل الدخول أولاً'; end if;
  if v_message = '' then raise exception 'اكتب رسالة البوق أولاً'; end if;
  select vip,vip_until into v_vip,v_until from public.profiles where id=v_sender and not banned;
  if not found or coalesce(v_vip,0)<1 or v_until is null or v_until<=now() then
    raise exception 'ميزة بوق الخادم تتطلب عضوية VIP نشطة';
  end if;
  select coalesce(value->'tiers'->v_vip::text,'{}'::jsonb) into v_tier
  from public.app_settings where key='vip_tiers' limit 1;
  v_privileges := coalesce(v_tier->'privileges','{}'::jsonb);
  if not coalesce((v_privileges->>'server_megaphone')::boolean,false) then
    raise exception 'بوق الخادم غير مفعّل لمستوى VIP الخاص بك';
  end if;
  v_limit := greatest(0,least(1000,coalesce((v_tier->>'megaphone_daily_limit')::integer,0)));
  if v_limit<1 then raise exception 'لم تحدد الإدارة عدد رسائل البوق لهذا المستوى'; end if;
  select coalesce(value,'{}'::jsonb) into v_display from public.app_settings where key='server_megaphone_display' limit 1;
  v_duration_raw := nullif(v_display->>'duration_seconds','');
  if v_duration_raw ~ '^[0-9]{1,3}$' then v_duration := greatest(3,least(60,v_duration_raw::integer)); end if;
  perform pg_advisory_xact_lock(hashtext(v_sender::text || ':server-megaphone'));
  select count(*)::integer into v_used from public.server_megaphone_events
  where sender_id=v_sender and created_at>=date_trunc('day',now());
  if v_used>=v_limit then raise exception 'وصلت إلى حد رسائل بوق الخادم اليومي'; end if;
  insert into public.server_megaphone_events(sender_id,message,vip_level,expires_at)
  values(v_sender,v_message,v_vip,now()+make_interval(secs => v_duration))
  returning * into v_event;
  return jsonb_build_object('ok',true,'id',v_event.id,'used',v_used+1,'limit',v_limit,'duration_seconds',v_duration);
end;
$function$;
revoke all on function public.send_server_megaphone(text) from public, anon;
grant execute on function public.send_server_megaphone(text) to authenticated;

-- Admins alone can retrieve active stealth identities and see them in their member list.
create or replace function public.get_room_gift_recipient_ids(p_room_id uuid)
returns table(user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select rm.user_id
  from public.room_members rm
  where rm.room_id = p_room_id
    and rm.last_seen_at > now() - interval '3 minutes'
    and auth.uid() is not null
    and (public.is_app_admin() or exists (
      select 1 from public.room_members me
      where me.room_id = p_room_id and me.user_id = auth.uid()
        and me.last_seen_at > now() - interval '3 minutes'
    ))
    and (public.is_app_admin() or rm.user_id = auth.uid() or not private.is_user_stealth(rm.user_id))
  order by rm.joined_at asc;
$$;
revoke all on function public.get_room_gift_recipient_ids(uuid) from public, anon;
grant execute on function public.get_room_gift_recipient_ids(uuid) to authenticated;

create or replace function public.get_room_stealth_user_ids(p_room_id uuid)
returns table(user_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_app_admin() then
    raise exception 'غير مصرح بعرض الجلسات الغامضة';
  end if;
  return query
    select rm.user_id
    from public.room_members rm
    join public.user_settings us on us.user_id = rm.user_id
    where rm.room_id = p_room_id
      and rm.last_seen_at > now() - interval '3 minutes'
      and coalesce((us.settings->>'stealth_session')::boolean,false)
      and nullif(us.settings->>'stealth_session_until','') is not null
      and (us.settings->>'stealth_session_until')::timestamptz > now();
end;
$$;
revoke all on function public.get_room_stealth_user_ids(uuid) from public, anon;
grant execute on function public.get_room_stealth_user_ids(uuid) to authenticated;

update public.app_settings
set value = coalesce(value,'{}'::jsonb) || jsonb_build_object(
  'duration_seconds', coalesce((value->>'duration_seconds')::integer,12),
  'top_offset_px', coalesce((value->>'top_offset_px')::integer,12),
  'horizontal_position', coalesce(value->>'horizontal_position','center')
), updated_at = now()
where key = 'server_megaphone_display';

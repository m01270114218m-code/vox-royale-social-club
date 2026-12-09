-- Restrict internal SECURITY DEFINER helpers and trigger functions from direct API execution.
-- Room members still need the per-event charisma value for the live room gift ticker.
create or replace function public.room_gift_event_charisma(
  p_gift_event_id uuid,
  p_receiver_id uuid
)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_room_id uuid;
begin
  if v_user is null then
    raise exception 'سجّل الدخول أولاً';
  end if;

  select e.room_id
    into v_room_id
  from public.room_gift_events e
  where e.id = p_gift_event_id
    and e.receiver_id = p_receiver_id;

  if v_room_id is null then
    return 0;
  end if;

  if not exists (
    select 1
    from public.room_members rm
    where rm.room_id = v_room_id
      and rm.user_id = v_user
  ) then
    raise exception 'غير مصرح';
  end if;

  return (
    select coalesce(sum(grl.points), 0)::bigint
    from public.gift_reward_ledger grl
    where grl.gift_event_id = p_gift_event_id
      and grl.receiver_id = p_receiver_id
      and grl.reversed_at is null
  );
end;
$function$;

-- These helpers are called only from SECURITY DEFINER admin/trigger code.
-- A direct RPC call could otherwise reverse another user's gift rewards or
-- close a host activity session and advance reward-task progress.
revoke execute on function public.reverse_gift_reward_event(uuid, text) from public, anon, authenticated;
revoke execute on function public.close_host_activity_session(uuid, uuid) from public, anon, authenticated;

-- Trigger-returning functions are not client RPCs. Their installed triggers
-- continue to invoke them; clients must not execute them directly.
do $block$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and p.prorettype = 'trigger'::regtype
  loop
    execute format(
      'revoke execute on function %s from public, anon, authenticated',
      f.signature
    );
  end loop;
end;
$block$;

-- All other SECURITY DEFINER functions exposed to anon are authenticated
-- app operations (their function bodies enforce ownership/role checks).
-- Preserve the two deliberately public directories.
do $block$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and has_function_privilege('anon', p.oid, 'EXECUTE')
      and p.prorettype <> 'trigger'::regtype
      and p.proname not in ('get_available_host_agencies', 'get_recharge_directory')
  loop
    execute format(
      'revoke execute on function %s from public, anon',
      f.signature
    );
    execute format(
      'grant execute on function %s to authenticated',
      f.signature
    );
  end loop;
end;
$block$;

revoke execute on function public.room_gift_event_charisma(uuid, uuid) from public, anon;
grant execute on function public.room_gift_event_charisma(uuid, uuid) to authenticated;

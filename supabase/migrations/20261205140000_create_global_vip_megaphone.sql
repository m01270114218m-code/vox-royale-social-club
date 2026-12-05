-- Global VIP megaphone: one persisted event is delivered to every active room.
create table if not exists public.server_megaphone_events (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 180),
  vip_level integer not null default 0 check (vip_level >= 0),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '12 seconds')
);

create index if not exists server_megaphone_events_created_at_idx
  on public.server_megaphone_events (created_at desc);

alter table public.server_megaphone_events enable row level security;
drop policy if exists server_megaphone_events_read on public.server_megaphone_events;
create policy server_megaphone_events_read
  on public.server_megaphone_events for select to authenticated using (true);

create or replace function public.send_server_megaphone(p_message text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sender uuid := auth.uid();
  v_vip integer := 0;
  v_message text := btrim(coalesce(p_message, ''));
  v_event public.server_megaphone_events%rowtype;
begin
  if v_sender is null then raise exception 'سجّل الدخول أولاً'; end if;
  if char_length(v_message) < 1 or char_length(v_message) > 180 then
    raise exception 'يجب أن تكون الرسالة من 1 إلى 180 حرفًا';
  end if;

  select coalesce(p.vip, 0) into v_vip
  from public.profiles p where p.id = v_sender and not p.banned;
  if not found then raise exception 'الحساب غير متاح'; end if;
  if v_vip < 1 then raise exception 'إرسال البوق متاح لمستخدمي VIP فقط'; end if;

  insert into public.server_megaphone_events(sender_id, message, vip_level, expires_at)
  values (v_sender, v_message, v_vip, now() + interval '12 seconds')
  returning * into v_event;

  return jsonb_build_object(
    'ok', true,
    'id', v_event.id,
    'expires_at', v_event.expires_at
  );
end;
$$;

revoke all on function public.send_server_megaphone(text) from public, anon;
grant execute on function public.send_server_megaphone(text) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'server_megaphone_events'
  ) then
    alter publication supabase_realtime add table public.server_megaphone_events;
  end if;
end $$;

create table if not exists public.server_megaphone_events (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 180),
  vip_level integer not null check (vip_level between 1 and 6),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '12 seconds')
);
create index if not exists server_megaphone_events_created_idx on public.server_megaphone_events(created_at desc);
create index if not exists server_megaphone_events_sender_day_idx on public.server_megaphone_events(sender_id,created_at desc);
alter table public.server_megaphone_events enable row level security;
drop policy if exists server_megaphone_events_live_read on public.server_megaphone_events;
create policy server_megaphone_events_live_read on public.server_megaphone_events for select to authenticated using (expires_at > now());

create or replace function public.send_server_megaphone(p_message text)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
begin
  if v_sender is null then raise exception 'سجّل الدخول أولاً'; end if;
  if v_message = '' then raise exception 'اكتب رسالة البوق أولاً'; end if;
  select vip,vip_until into v_vip,v_until from public.profiles where id=v_sender and not banned;
  if not found or coalesce(v_vip,0)<1 or v_until is null or v_until<=now() then raise exception 'ميزة بوق الخادم تتطلب عضوية VIP نشطة'; end if;
  select coalesce(value->'tiers'->v_vip::text,'{}'::jsonb) into v_tier from public.app_settings where key='vip_tiers' limit 1;
  v_privileges := coalesce(v_tier->'privileges','{}'::jsonb);
  if not coalesce((v_privileges->>'server_megaphone')::boolean,false) then raise exception 'بوق الخادم غير مفعّل لمستوى VIP الخاص بك'; end if;
  v_limit := greatest(0,least(1000,coalesce((v_tier->>'megaphone_daily_limit')::integer,0)));
  if v_limit<1 then raise exception 'لم تحدد الإدارة عدد رسائل البوق لهذا المستوى'; end if;
  perform pg_advisory_xact_lock(hashtext(v_sender::text || ':server-megaphone'));
  select count(*)::integer into v_used from public.server_megaphone_events where sender_id=v_sender and created_at>=date_trunc('day',now());
  if v_used>=v_limit then raise exception 'وصلت إلى حد رسائل بوق الخادم اليومي'; end if;
  insert into public.server_megaphone_events(sender_id,message,vip_level,expires_at) values(v_sender,v_message,v_vip,now()+interval '12 seconds') returning * into v_event;
  return jsonb_build_object('ok',true,'id',v_event.id,'used',v_used+1,'limit',v_limit);
end;
$$;
revoke all on function public.send_server_megaphone(text) from public,anon;
grant execute on function public.send_server_megaphone(text) to authenticated;
do $$ begin alter publication supabase_realtime add table public.server_megaphone_events; exception when duplicate_object then null; end; $$;
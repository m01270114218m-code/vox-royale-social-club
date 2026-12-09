drop function if exists public.save_room_settings(text,text,text,text,smallint);

create or replace function public.save_room_settings(
  p_room_id uuid,
  p_name text,
  p_notice text,
  p_cover_url text,
  p_background_url text,
  p_mic_count smallint,
  p_country text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  saved public.rooms;
begin
  if actor is null then
    raise exception 'سجّل الدخول أولاً';
  end if;
  if p_room_id is null then
    raise exception 'الغرفة غير محددة';
  end if;
  if char_length(coalesce(p_name,'')) > 60 then
    raise exception 'اسم الغرفة طويل جداً';
  end if;
  if char_length(coalesce(p_notice,'')) > 200 then
    raise exception 'إعلان الغرفة طويل جداً';
  end if;
  if p_mic_count is null or p_mic_count < 1 or p_mic_count > 20 then
    raise exception 'عدد الميكات يجب أن يكون من 1 إلى 20';
  end if;
  if coalesce(p_country,'') not in ('🇪🇬','🇾🇪','🇸🇦','🇦🇪','🇯🇴','🇲🇦') then
    raise exception 'دولة الغرفة غير صحيحة';
  end if;

  select r.* into saved
  from public.rooms r
  where r.id = p_room_id
    and (
      r.owner_id = actor
      or exists (
        select 1 from public.room_members rm
        where rm.room_id = r.id and rm.user_id = actor and rm.role = 'owner'
      )
    )
  for update;

  if saved.id is null then
    raise exception 'هذه الغرفة غير موجودة أو ليست ملكك';
  end if;

  update public.rooms r
  set name = coalesce(nullif(btrim(p_name),''), r.name),
      title = coalesce(nullif(btrim(p_name),''), r.title),
      notice = coalesce(p_notice,''),
      description = coalesce(p_notice,''),
      cover = coalesce(nullif(p_cover_url,''), r.cover),
      cover_url = coalesce(nullif(p_cover_url,''), r.cover_url),
      background_url = coalesce(nullif(p_background_url,''), r.background_url),
      country = p_country,
      updated_at = now()
  where r.id = p_room_id
  returning r.* into saved;

  insert into public.room_controls(room_id,mic_count,updated_at)
  values(saved.id,p_mic_count,now())
  on conflict(room_id) do update
    set mic_count=excluded.mic_count,updated_at=now();

  insert into public.room_seats(room_id,seat_number,seat_status)
  select saved.id,s.n,'available'
  from generate_series(0,19) s(n)
  where not exists(
    select 1 from public.room_seats rs
    where rs.room_id=saved.id and rs.seat_number=s.n
  )
  on conflict do nothing;

  return jsonb_build_object(
    'id',saved.id,
    'room_uid',saved.room_uid,
    'name',saved.name,
    'notice',saved.notice,
    'cover_url',saved.cover_url,
    'background_url',saved.background_url,
    'country',saved.country,
    'mic_count',p_mic_count,
    'updated_at',saved.updated_at
  );
end;
$function$;

revoke all on function public.save_room_settings(uuid,text,text,text,text,smallint,text) from public,anon;
grant execute on function public.save_room_settings(uuid,text,text,text,text,smallint,text) to authenticated;

-- Persist the uploaded room background URL. Earlier RPC versions accepted this argument
-- but did not write it to rooms.background_url, so the UI reported success while the
-- background disappeared after refresh.
create or replace function public.save_room_settings(
  p_name text,
  p_notice text,
  p_cover_url text default null,
  p_background_url text default null,
  p_mic_count smallint default 8,
  p_country text default '🇪🇬'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $function$
declare
  actor uuid := auth.uid();
  saved public.rooms;
begin
  if actor is null then raise exception 'سجّل الدخول أولاً'; end if;
  if char_length(coalesce(p_name,'')) > 60 then raise exception 'اسم الغرفة طويل جداً'; end if;
  if char_length(coalesce(p_notice,'')) > 200 then raise exception 'إعلان الغرفة طويل جداً'; end if;
  if p_mic_count is null or p_mic_count < 1 or p_mic_count > 20 then raise exception 'عدد الميكات يجب أن يكون من 1 إلى 20'; end if;
  if coalesce(p_country,'') not in ('🇪🇬','🇾🇪','🇸🇦','🇦🇪','🇯🇴','🇲🇦') then raise exception 'دولة الغرفة غير صحيحة'; end if;

  select r.* into saved
  from public.rooms r
  where r.owner_id = actor
     or exists(select 1 from public.room_members rm where rm.room_id = r.id and rm.user_id = actor and rm.role = 'owner')
  order by r.updated_at desc nulls last, r.created_at desc
  limit 1;
  if saved.id is null then raise exception 'لم يتم العثور على غرفة مملوكة لهذا الحساب'; end if;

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
  where r.id = saved.id
  returning r.* into saved;

  insert into public.room_controls(room_id,mic_count,updated_at)
  values(saved.id,p_mic_count,now())
  on conflict(room_id) do update set mic_count=excluded.mic_count,updated_at=now();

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
revoke all on function public.save_room_settings(text,text,text,text,smallint,text) from public, anon;
grant execute on function public.save_room_settings(text,text,text,text,smallint,text) to authenticated;

-- One canonical public ID: profiles.special_id when present, otherwise profiles.uid.
-- The internal profiles.id UUID remains private and is never used as a displayed ID.

create or replace function public.admin_set_user_special_id(
  p_user_id uuid,
  p_new_special_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  new_public_id text := nullif(btrim(p_new_special_id), '');
begin
  if auth.uid() is null or not public.is_app_admin() then
    raise exception 'غير مصرح بتعديل ID المستخدم';
  end if;

  if p_user_id is null then
    raise exception 'المستخدم غير محدد';
  end if;

  if new_public_id is null then
    raise exception 'اكتب ID جديدًا';
  end if;

  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'المستخدم غير موجود';
  end if;

  -- A public ID must not collide with another user's current ID or fallback UID.
  if exists (
    select 1
      from public.profiles p
     where p.id <> p_user_id
       and (
         lower(btrim(coalesce(nullif(p.special_id, ''), p.uid::text))) = lower(new_public_id)
         or lower(btrim(coalesce(p.special_id, ''))) = lower(new_public_id)
         or p.uid::text = new_public_id
       )
  ) then
    raise exception 'هذا ID مستخدم بالفعل، اختر ID آخر';
  end if;

  update public.profiles
     set special_id = new_public_id,
         updated_at = now()
   where id = p_user_id;

exception
  when unique_violation then
    raise exception 'هذا ID مستخدم بالفعل، اختر ID آخر';
end;
$function$;

revoke all on function public.admin_set_user_special_id(uuid, text) from public, anon;
grant execute on function public.admin_set_user_special_id(uuid, text) to authenticated;

-- Keep VIP-generated IDs unique against both existing special IDs and fallback UIDs.
do $migration$
declare
  definition text;
  old_condition text := 'where lower(btrim(p.special_id))=lower(btrim(generated_special_id)) and p.id<>actor';
  new_condition text := 'where p.id<>actor and (lower(btrim(p.special_id))=lower(btrim(generated_special_id)) or p.uid::text=generated_special_id)';
begin
  definition := pg_get_functiondef('public.purchase_vip(integer)'::regprocedure);
  if position(old_condition in definition) = 0 then
    if position(new_condition in definition) = 0 then
      raise exception 'Could not locate VIP public-ID uniqueness check';
    end if;
  else
    execute replace(definition, old_condition, new_condition);
  end if;
end;
$migration$;

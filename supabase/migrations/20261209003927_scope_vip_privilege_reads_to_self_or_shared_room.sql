create or replace function public.vip_has_privilege(p_user_id uuid, p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce((
    select coalesce(p.vip,0) between 1 and 6
       and p.vip_until is not null
       and p.vip_until > now()
       and coalesce((s.value->'tiers'->p.vip::text->'privileges'->>p_key)::boolean,false)
    from public.profiles p
    left join public.app_settings s on s.key='vip_tiers'
    where p.id=p_user_id
      and p.banned=false
      and auth.uid() is not null
      and (
        p_user_id=auth.uid()
        or exists (
          select 1
          from public.room_members mine
          join public.room_members theirs on theirs.room_id=mine.room_id
          where mine.user_id=auth.uid()
            and theirs.user_id=p_user_id
        )
        or exists (
          select 1 from public.user_roles ur
          where ur.user_id=auth.uid()
            and ur.role::text in ('admin','super_admin')
        )
        or exists (
          select 1 from public.admin_roles ar
          where ar.user_id=auth.uid()
            and ar.role::text in ('admin','super_admin')
        )
      )
  ),false);
$function$;

create or replace function public.vip_discounted_price(p_user_id uuid, p_price bigint)
returns bigint
language sql
stable
security definer
set search_path = ''
as $function$
  select greatest(
    0,
    floor(
      p_price * (
        100 - case
          when auth.uid() is not null
           and (
             p_user_id=auth.uid()
             or exists (
               select 1 from public.user_roles ur
               where ur.user_id=auth.uid()
                 and ur.role::text in ('admin','super_admin')
             )
             or exists (
               select 1 from public.admin_roles ar
               where ar.user_id=auth.uid()
                 and ar.role::text in ('admin','super_admin')
             )
           )
           and public.vip_has_privilege(p_user_id,'store_discount')
          then 10 else 0
        end
      ) / 100.0
    )
  )::bigint;
$function$;

revoke execute on function public.vip_has_privilege(uuid,text) from public, anon;
grant execute on function public.vip_has_privilege(uuid,text) to authenticated;
revoke execute on function public.vip_discounted_price(uuid,bigint) from public, anon;
grant execute on function public.vip_discounted_price(uuid,bigint) to authenticated;

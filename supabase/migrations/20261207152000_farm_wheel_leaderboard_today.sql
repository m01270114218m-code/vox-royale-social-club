create or replace function private.farm_wheel_top_players_today(p_limit integer default 10)
returns table(name text,total bigint,is_me boolean)
language plpgsql
security definer
set search_path=pg_catalog,public
as $$
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'AUTH_REQUIRED';
  end if;
  return query
    select coalesce(nullif(p.name,''),nullif(p.special_id,''),'لاعب')::text,
           sum(r.payout)::bigint,
           (r.user_id=auth.uid())
      from public.farm_wheel_rounds r
      join public.profiles p on p.id=r.user_id
     where r.created_at >= date_trunc('day',now())
     group by r.user_id,p.name,p.special_id
     order by sum(r.payout) desc
     limit greatest(1,least(20,coalesce(p_limit,10)));
end
$$;
revoke all on function private.farm_wheel_top_players_today(integer) from public,anon,authenticated;
grant execute on function private.farm_wheel_top_players_today(integer) to authenticated;
create or replace function public.farm_wheel_top_players_today(p_limit integer default 10)
returns table(name text,total bigint,is_me boolean)
language sql
security invoker
set search_path=pg_catalog,private
as $$
  select * from private.farm_wheel_top_players_today(p_limit);
$$;
revoke all on function public.farm_wheel_top_players_today(integer) from public,anon;
grant execute on function public.farm_wheel_top_players_today(integer) to authenticated;

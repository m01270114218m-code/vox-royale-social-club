create or replace function public.roulette_get_room_state()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_uid uuid := auth.uid();
  v_state jsonb;
  v_round_id uuid;
  v_players jsonb := '[]'::jsonb;
  v_leaderboard jsonb := '[]'::jsonb;
  v_me jsonb;
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'AUTH_REQUIRED';
  end if;

  v_state := public.roulette_get_state();
  v_round_id := nullif(v_state->>'round_id', '')::uuid;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', q.user_id,
      'name', q.name,
      'avatar', q.avatar,
      'total_bet', q.total_bet,
      'bets', q.bets,
      'me', q.user_id = v_uid
    ) order by q.total_bet desc, q.name
  ), '[]'::jsonb)
  into v_players
  from (
    select
      b.user_id,
      coalesce(nullif(p.display_name, ''), nullif(p.name, ''), p.username, 'عضو') as name,
      coalesce(nullif(p.avatar_url, ''), nullif(p.avatar, ''), '') as avatar,
      sum(b.amount)::bigint as total_bet,
      jsonb_agg(jsonb_build_object('selection', b.selection, 'amount', b.amount) order by b.selection) as bets
    from (
      select user_id, selection, sum(amount)::bigint as amount
      from public.roulette_bets
      where round_id = v_round_id and status = 'placed'
      group by user_id, selection
    ) b
    join public.profiles p on p.id = b.user_id
    group by b.user_id, p.display_name, p.name, p.username, p.avatar_url, p.avatar
  ) q;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', q.user_id,
      'name', q.name,
      'avatar', q.avatar,
      'total_win', q.total_win,
      'me', q.user_id = v_uid
    ) order by q.total_win desc, q.name
  ), '[]'::jsonb)
  into v_leaderboard
  from (
    select
      b.user_id,
      coalesce(nullif(p.display_name, ''), nullif(p.name, ''), p.username, 'عضو') as name,
      coalesce(nullif(p.avatar_url, ''), nullif(p.avatar, ''), '') as avatar,
      sum(b.payout)::bigint as total_win
    from public.roulette_bets b
    join public.profiles p on p.id = b.user_id
    where b.status = 'won'
    group by b.user_id, p.display_name, p.name, p.username, p.avatar_url, p.avatar
    order by sum(b.payout) desc
    limit 20
  ) q;

  select jsonb_build_object(
    'id', p.id,
    'name', coalesce(nullif(p.display_name, ''), nullif(p.name, ''), p.username, 'عضو'),
    'avatar', coalesce(nullif(p.avatar_url, ''), nullif(p.avatar, ''), '')
  )
  into v_me
  from public.profiles p
  where p.id = v_uid;

  return v_state || jsonb_build_object(
    'players', v_players,
    'leaderboard', v_leaderboard,
    'me', coalesce(v_me, '{}'::jsonb)
  );
end;
$function$;

revoke all on function public.roulette_get_room_state() from public, anon;
grant execute on function public.roulette_get_room_state() to authenticated;

create or replace function public.roulette_place_bets(
  p_bets jsonb,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_uid uuid := auth.uid();
  v_item record;
  v_index integer := 0;
  v_total bigint := 0;
  v_results jsonb := '[]'::jsonb;
  v_result jsonb;
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_bets is null or jsonb_typeof(p_bets) <> 'array' then
    raise exception 'INVALID_BETS';
  end if;
  if jsonb_array_length(p_bets) < 1 or jsonb_array_length(p_bets) > 3 then
    raise exception 'INVALID_BETS';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 16 or length(p_idempotency_key) > 80 then
    raise exception 'INVALID_IDEMPOTENCY_KEY';
  end if;

  for v_item in
    select x.selection, x.amount
    from jsonb_to_recordset(p_bets) as x(selection text, amount bigint)
  loop
    if v_item.selection not in ('melon', 'grape', 'seven')
       or v_item.amount is null or v_item.amount <= 0 or v_item.amount > 1000000 then
      raise exception 'INVALID_BET';
    end if;

    v_index := v_index + 1;
    v_result := public.roulette_place_bet(
      v_item.selection,
      v_item.amount,
      p_idempotency_key || ':' || v_index::text
    );
    v_total := v_total + v_item.amount;
    v_results := v_results || jsonb_build_array(v_result);
  end loop;

  return jsonb_build_object('bets', v_results, 'total', v_total);
end;
$function$;

revoke all on function public.roulette_place_bets(jsonb, text) from public, anon;
grant execute on function public.roulette_place_bets(jsonb, text) to authenticated;
create or replace function public.roulette_get_state()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_round public.roulette_rounds%rowtype;
  v_balance bigint;
  v_bets jsonb;
  v_history jsonb;
  v_last_result jsonb;
  v_leaderboard jsonb;
  v_my_history jsonb;
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'AUTH_REQUIRED';
  end if;
  perform private.roulette_settle_due_rounds();
  v_round := private.roulette_ensure_current_round();
  select coins into v_balance from public.profiles where id = v_uid;
  if not found then raise exception 'PROFILE_NOT_FOUND'; end if;

  select coalesce(jsonb_object_agg(selection, amount), '{}'::jsonb) into v_bets
  from (
    select selection, sum(amount)::bigint as amount
    from public.roulette_bets where round_id = v_round.id and user_id = v_uid group by selection
  ) b;

  select coalesce(jsonb_agg(jsonb_build_object(
    'round_no', r.round_no, 'outcome', r.outcome, 'settled_at', r.settled_at
  ) order by r.round_no desc), '[]'::jsonb) into v_history
  from (
    select round_no, outcome, settled_at from public.roulette_rounds
    where status = 'settled' order by round_no desc limit 12
  ) r;

  select jsonb_build_object(
    'round_no', r.round_no, 'outcome', r.outcome,
    'bet', coalesce(sum(b.amount), 0), 'win', coalesce(sum(b.payout), 0),
    'winners', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', coalesce(nullif(p.display_name, ''), nullif(p.name, ''), p.username, 'عضو'),
        'win', w.total_win, 'me', w.user_id = v_uid
      ) order by w.total_win desc)
      from (
        select user_id, sum(payout)::bigint as total_win
        from public.roulette_bets where round_id = r.id and payout > 0
        group by user_id order by sum(payout) desc limit 3
      ) w join public.profiles p on p.id = w.user_id
    ), '[]'::jsonb)
  )
  into v_last_result
  from (
    select id, round_no, outcome from public.roulette_rounds
    where status = 'settled' order by round_no desc limit 1
  ) r
  left join public.roulette_bets b on b.round_id = r.id and b.user_id = v_uid
  group by r.id, r.round_no, r.outcome;

  select coalesce(jsonb_agg(jsonb_build_object(
    'round', h.round_no, 'sym', h.outcome, 'bet', h.bet_total, 'win', h.win_total
  ) order by h.round_no desc), '[]'::jsonb)
  into v_my_history
  from (
    select r.round_no, r.outcome, sum(b.amount)::bigint as bet_total, sum(b.payout)::bigint as win_total
    from public.roulette_bets b join public.roulette_rounds r on r.id = b.round_id
    where b.user_id = v_uid and r.status = 'settled'
    group by r.round_no, r.outcome order by r.round_no desc limit 50
  ) h;

  select coalesce(jsonb_agg(jsonb_build_object(
    'name', coalesce(nullif(p.display_name, ''), nullif(p.name, ''), p.username, 'عضو'),
    'total_win', leaders.total_win
  ) order by leaders.total_win desc), '[]'::jsonb)
  into v_leaderboard
  from (
    select user_id, sum(payout)::bigint as total_win
    from public.roulette_bets where status = 'won'
    group by user_id order by sum(payout) desc limit 20
  ) leaders join public.profiles p on p.id = leaders.user_id;

  return jsonb_build_object(
    'round_id', v_round.id, 'round_no', v_round.round_no, 'locks_at', v_round.locks_at,
    'server_now', clock_timestamp(), 'balance', v_balance, 'bets', v_bets,
    'history', v_history, 'last_result', v_last_result,
    'my_history', v_my_history, 'leaderboard', v_leaderboard
  );
end;
$$;

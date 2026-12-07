-- Repair Farm Wheel round settlement: qualify the recent-outcome column and
-- keep the canonical profile balance, wallet mirror, and transaction history atomic.
do $farm_wheel_repair$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef('private.farm_wheel_play_round_core(jsonb,text)'::regprocedure);

  v_old := $old$
      select outcome, created_at, id
      from public.farm_wheel_rounds
      where user_id = actor
      order by created_at desc, id desc
      limit 2
$old$;
  v_new := $new$
      select r.outcome, r.created_at, r.id
      from public.farm_wheel_rounds as r
      where r.user_id = actor
      order by r.created_at desc, r.id desc
      limit 2
$new$;
  if position(v_old in v_definition) = 0 then
    raise exception 'FARM_WHEEL_RECENT_OUTCOME_QUERY_NOT_FOUND';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $old$'outcome', (select outcome from public.farm_wheel_rounds where id = result_id),$old$;
  v_new := $new$'outcome', (select existing_round.outcome from public.farm_wheel_rounds as existing_round where existing_round.id = result_id),$new$;
  if position(v_old in v_definition) = 0 then
    raise exception 'FARM_WHEEL_IDEMPOTENCY_OUTCOME_QUERY_NOT_FOUND';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $old$
  returning coins into balance_now;
$old$;
  v_new := $new$
  returning coins into balance_now;

  insert into public.wallets(user_id, coins, diamonds, updated_at)
  select actor, p.coins, coalesce(p.diamonds, 0), now()
  from public.profiles as p
  where p.id = actor
  on conflict (user_id) do update
    set coins = excluded.coins,
        updated_at = excluded.updated_at;
$new$;
  if position(v_old in v_definition) = 0 then
    raise exception 'FARM_WHEEL_PROFILE_BALANCE_UPDATE_NOT_FOUND';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $old$
  returning id into result_id;

  insert into public.coin_ledger(sender_id, recipient_id, amount, kind)
$old$;
  v_new := $new$
  returning id into result_id;

  insert into public.wallet_transactions(
    user_id, transaction_type, amount, currency, reference_type, reference_id, metadata
  ) values (
    actor, 'farm_wheel_bet', -total, 'coins', 'farm_wheel',
    result_id::text || ':bet',
    jsonb_build_object('round_id', result_id, 'outcome', outcome)
  );

  if win_amount > 0 then
    insert into public.wallet_transactions(
      user_id, transaction_type, amount, currency, reference_type, reference_id, metadata
    ) values (
      actor, 'farm_wheel_win', win_amount, 'coins', 'farm_wheel',
      result_id::text || ':win',
      jsonb_build_object('round_id', result_id, 'outcome', outcome)
    );
  end if;

  insert into public.coin_ledger(sender_id, recipient_id, amount, kind)
$new$;
  if position(v_old in v_definition) = 0 then
    raise exception 'FARM_WHEEL_LEDGER_INSERT_POINT_NOT_FOUND';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  execute v_definition;
end
$farm_wheel_repair$;

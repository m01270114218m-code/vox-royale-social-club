create or replace function private.roulette_settle_due_rounds()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare
  v_round public.roulette_rounds%rowtype;
  v_bet public.roulette_bets%rowtype;
  v_bytes bytea;
  v_roll integer;
  v_outcome text;
  v_payout bigint;
  v_settings jsonb;
  v_multiplier integer;
  v_chance_seven integer;
  v_chance_melon integer;
  v_chance_grape integer;
  v_previous_outcome text;
  v_recent_same integer;
  v_weight_seven integer;
  v_weight_melon integer;
  v_weight_grape integer;
  v_total_weight integer;
begin
  select s.value into v_settings
  from public.app_settings s
  where s.key = 'roulette_game' or s.setting_key = 'roulette_game'
  order by s.updated_at desc
  limit 1;

  v_chance_seven := greatest(0, least(100, coalesce(nullif(v_settings->>'chance_seven', '')::integer, 10)));
  v_chance_melon := greatest(0, least(100, coalesce(nullif(v_settings->>'chance_melon', '')::integer, 45)));
  v_chance_grape := greatest(0, least(100, coalesce(nullif(v_settings->>'chance_grape', '')::integer, 45)));
  if v_chance_seven + v_chance_melon + v_chance_grape <> 100 then
    v_chance_seven := 10;
    v_chance_melon := 45;
    v_chance_grape := 45;
  end if;

  for v_round in
    select * from public.roulette_rounds
    where status = 'open' and locks_at <= clock_timestamp()
    order by locks_at, round_no
    for update skip locked
  loop
    update public.roulette_rounds set status = 'locked' where id = v_round.id;

    select outcome into v_previous_outcome
    from public.roulette_rounds
    where status = 'settled'
    order by round_no desc
    limit 1;

    select count(*)::integer into v_recent_same
    from (
      select outcome
      from public.roulette_rounds
      where status = 'settled'
      order by round_no desc
      limit 3
    ) recent
    where recent.outcome = v_previous_outcome;

    if v_previous_outcome is not null and v_recent_same >= 3 then
      -- Public anti-streak rule: after three identical results, the next round
      -- redistributes the published base weights across the other two results.
      v_weight_seven := case when v_previous_outcome = 'seven' then 0 else v_chance_seven end;
      v_weight_melon := case when v_previous_outcome = 'melon' then 0 else v_chance_melon end;
      v_weight_grape := case when v_previous_outcome = 'grape' then 0 else v_chance_grape end;
      v_total_weight := v_weight_seven + v_weight_melon + v_weight_grape;

      v_bytes := extensions.gen_random_bytes(2);
      v_roll := ((get_byte(v_bytes, 0) * 256) + get_byte(v_bytes, 1)) % v_total_weight;
      if v_roll < v_weight_seven then
        v_outcome := 'seven';
      elsif v_roll < v_weight_seven + v_weight_melon then
        v_outcome := 'melon';
      else
        v_outcome := 'grape';
      end if;
    else
      v_bytes := extensions.gen_random_bytes(2);
      v_roll := ((get_byte(v_bytes, 0) * 256) + get_byte(v_bytes, 1)) % 10000;
      if v_roll < v_chance_seven * 100 then
        v_outcome := 'seven';
      elsif v_roll < (v_chance_seven + v_chance_melon) * 100 then
        v_outcome := 'melon';
      else
        v_outcome := 'grape';
      end if;
    end if;

    for v_bet in
      select * from public.roulette_bets
      where round_id = v_round.id and status = 'placed'
      for update
    loop
      if v_bet.selection = v_outcome then
        v_multiplier := case
          when v_outcome = 'seven' then greatest(1, least(50, coalesce(nullif(v_settings->>'payout_seven', '')::integer, 8)))
          when v_outcome = 'melon' then greatest(1, least(50, coalesce(nullif(v_settings->>'payout_melon', '')::integer, 2)))
          else greatest(1, least(50, coalesce(nullif(v_settings->>'payout_grape', '')::integer, 2)))
        end;
        v_payout := v_bet.amount * v_multiplier;
        perform public.roulette_apply_wallet(
          v_bet.user_id, v_payout, v_bet.id::text || ':win', 'roulette_win',
          jsonb_build_object('round_id', v_round.id, 'bet_id', v_bet.id, 'outcome', v_outcome, 'multiplier', v_multiplier)
        );
        update public.roulette_bets
          set status = 'won', payout = v_payout, settled_at = clock_timestamp()
          where id = v_bet.id;
      else
        update public.roulette_bets
          set status = 'lost', payout = 0, settled_at = clock_timestamp()
          where id = v_bet.id;
      end if;
    end loop;

    update public.roulette_rounds
      set status = 'settled', outcome = v_outcome, settled_at = clock_timestamp()
      where id = v_round.id;
  end loop;
end;
$$;

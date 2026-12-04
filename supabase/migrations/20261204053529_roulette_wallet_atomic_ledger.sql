create unique index if not exists wallet_transactions_roulette_reference_uidx
  on public.wallet_transactions (reference_type, reference_id)
  where reference_type = 'roulette';

create or replace function public.roulette_apply_wallet(
  p_user_id uuid,
  p_delta bigint,
  p_reference_id text,
  p_transaction_type text,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_coins bigint;
  v_diamonds bigint;
  v_existing uuid;
begin
  if p_user_id is null or p_reference_id is null or length(p_reference_id) = 0 or p_delta = 0 then
    raise exception 'INVALID_WALLET_ADJUSTMENT';
  end if;
  if p_transaction_type not in ('roulette_bet', 'roulette_win', 'roulette_refund') then
    raise exception 'INVALID_TRANSACTION_TYPE';
  end if;

  select coins, diamonds into v_coins, v_diamonds
  from public.profiles where id = p_user_id for update;
  if not found then raise exception 'PROFILE_NOT_FOUND'; end if;

  select id into v_existing
  from public.wallet_transactions
  where reference_type = 'roulette' and reference_id = p_reference_id;
  if found then
    return jsonb_build_object('balance', v_coins, 'duplicate', true);
  end if;

  if v_coins + p_delta < 0 then raise exception 'INSUFFICIENT_FUNDS'; end if;

  update public.profiles
  set coins = coins + p_delta
  where id = p_user_id
  returning coins into v_coins;

  insert into public.wallets (user_id, coins, diamonds, updated_at)
  values (p_user_id, v_coins, v_diamonds, now())
  on conflict (user_id) do update
    set coins = excluded.coins,
        diamonds = excluded.diamonds,
        updated_at = now();

  insert into public.wallet_transactions (
    user_id, transaction_type, amount, currency, reference_type, reference_id, metadata
  ) values (
    p_user_id, p_transaction_type, p_delta, 'coins', 'roulette', p_reference_id,
    coalesce(p_metadata, '{}'::jsonb)
  );

  return jsonb_build_object('balance', v_coins, 'duplicate', false);
end;
$function$;

revoke all on function public.roulette_apply_wallet(uuid, bigint, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.roulette_apply_wallet(uuid, bigint, text, text, jsonb) to service_role;

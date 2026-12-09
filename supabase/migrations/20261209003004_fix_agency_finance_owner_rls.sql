-- Agency finance rows are keyed by the agency UUID, not the owner's profile UUID.
-- The previous predicates accidentally compared agencies.id to agencies.owner_id,
-- preventing agency owners from reading their own finance records.
alter policy finance_earnings_owner_read
on public.finance_earnings_ledger
using (
  (
    owner_type = 'host'
    and owner_id = (select auth.uid())
  )
  or (
    owner_type = 'agency'
    and exists (
      select 1
      from public.agencies a
      where a.id = finance_earnings_ledger.owner_id
        and a.owner_id = (select auth.uid())
    )
  )
  or (select public.is_app_admin())
);

alter policy finance_wallet_transactions_owner_read
on public.finance_wallet_transactions
using (
  (
    owner_type = 'host'
    and owner_id = (select auth.uid())
  )
  or (
    owner_type = 'agency'
    and exists (
      select 1
      from public.agencies a
      where a.id = finance_wallet_transactions.owner_id
        and a.owner_id = (select auth.uid())
    )
  )
  or (select public.is_app_admin())
);

alter policy finance_wallets_owner_read
on public.finance_wallets
using (
  (
    owner_type = 'host'
    and owner_id = (select auth.uid())
  )
  or (
    owner_type = 'agency'
    and exists (
      select 1
      from public.agencies a
      where a.id = finance_wallets.owner_id
        and a.owner_id = (select auth.uid())
    )
  )
  or (select public.is_app_admin())
);

alter policy finance_withdrawals_owner_read
on public.finance_withdrawal_requests
using (
  (
    owner_type = 'host'
    and owner_id = (select auth.uid())
  )
  or requested_by = (select auth.uid())
  or (
    owner_type = 'agency'
    and exists (
      select 1
      from public.agencies a
      where a.id = finance_withdrawal_requests.owner_id
        and a.owner_id = (select auth.uid())
    )
  )
  or (select public.is_app_admin())
);

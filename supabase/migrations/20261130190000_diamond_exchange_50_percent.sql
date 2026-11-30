-- Diamond wallet exchange: 50% conversion (2 diamonds = 1 coin).
create or replace function public.exchange_diamonds_to_coins(p_diamonds bigint)
returns bigint
language plpgsql
security definer
set search_path=public
as $$
declare
  actor uuid := auth.uid();
  coins_out bigint;
begin
  if actor is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_diamonds is null or p_diamonds <= 0 then raise exception 'عدد الألماس غير صحيح'; end if;
  if p_diamonds % 2 <> 0 then raise exception 'يجب فك الألماس بعدد زوجي'; end if;
  coins_out := p_diamonds / 2;
  update public.profiles
     set diamonds = diamonds - p_diamonds,
         coins = coins + coins_out
   where id = actor and diamonds >= p_diamonds;
  if not found then raise exception 'رصيد الألماس غير كافٍ'; end if;
  insert into public.coin_ledger(sender_id, recipient_id, amount, kind)
  values (actor, actor, coins_out, 'diamond_exchange');
  return coins_out;
end;
$$;

revoke all on function public.exchange_diamonds_to_coins(bigint) from public, anon;
grant execute on function public.exchange_diamonds_to_coins(bigint) to authenticated;
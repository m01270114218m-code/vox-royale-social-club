create table if not exists public.farm_wheel_rounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  bets jsonb not null,
  outcome text not null,
  staked bigint not null check (staked > 0),
  payout bigint not null default 0 check (payout >= 0),
  created_at timestamptz not null default now(),
  unique(user_id,idempotency_key)
);
alter table public.farm_wheel_rounds enable row level security;
drop policy if exists farm_wheel_rounds_read_own on public.farm_wheel_rounds;
create policy farm_wheel_rounds_read_own on public.farm_wheel_rounds for select to authenticated using (user_id=auth.uid());
create or replace function private.farm_wheel_play_round_core(p_bets jsonb,p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,extensions as $$
declare
  actor uuid:=auth.uid(); item record; total bigint:=0; win_amount bigint:=0; balance_now bigint;
  result_id uuid; roll integer; outcome text; cfg jsonb; chance_total integer:=0;
  weights integer[]; ids text[]:=array['chicken','octopus','fish','meat','grapes','lettuce','corn','strawberry'];
  defaults integer[]:=array[1000,1000,1000,1000,1500,1500,1500,1500];
  mult numeric; index_no integer:=0; cursor_value integer:=0; v_bytes bytea; v_raw bigint; v_limit bigint;
begin
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED'; end if;
  if p_idempotency_key is null or length(p_idempotency_key)<16 or length(p_idempotency_key)>80 then raise exception 'INVALID_IDEMPOTENCY_KEY'; end if;
  if jsonb_typeof(p_bets)<>'array' or jsonb_array_length(p_bets)<1 or jsonb_array_length(p_bets)>6 then raise exception 'INVALID_BETS'; end if;
  select value into cfg from public.app_settings where key='farm_wheel_game' order by updated_at desc limit 1;
  if coalesce((cfg->>'enabled')::boolean,true)=false then raise exception 'GAME_DISABLED'; end if;
  for item in select selection,amount from jsonb_to_recordset(p_bets) as x(selection text,amount bigint) loop
    if item.selection not in ('chicken','octopus','fish','meat','grapes','lettuce','corn','strawberry') or item.amount is null or item.amount<=0 or item.amount>10000000 then raise exception 'INVALID_BET'; end if;
    if exists(select 1 from jsonb_to_recordset(p_bets) as y(selection text,amount bigint) where y.selection=item.selection group by y.selection having count(*)>1) then raise exception 'DUPLICATE_SELECTION'; end if;
    total:=total+item.amount;
  end loop;
  if total>20000000 then raise exception 'ROUND_BET_LIMIT'; end if;
  select coins into balance_now from public.profiles where id=actor for update;
  if not found then raise exception 'PROFILE_NOT_FOUND'; end if;
  select id,payout into result_id,win_amount from public.farm_wheel_rounds where user_id=actor and idempotency_key=p_idempotency_key;
  if found then return jsonb_build_object('round_id',result_id,'balance',balance_now,'staked',total,'won',win_amount,'outcome',(select outcome from public.farm_wheel_rounds where id=result_id),'duplicate',true); end if;
  if balance_now<total then raise exception 'INSUFFICIENT_FUNDS'; end if;
  for index_no in 1..8 loop
    chance_total:=chance_total+greatest(0,least(10000,coalesce((cfg->('chance_'||ids[index_no]))::integer,defaults[index_no])));
  end loop;
  if chance_total<=0 then raise exception 'INVALID_GAME_WEIGHTS'; end if;
  -- Cryptographically secure result; the browser never selects the winning food.
  v_limit:=floor(4294967296::numeric/chance_total)*chance_total;
  loop
    v_bytes:=extensions.gen_random_bytes(4);
    v_raw:=get_byte(v_bytes,0)::bigint*16777216+get_byte(v_bytes,1)::bigint*65536+
      get_byte(v_bytes,2)::bigint*256+get_byte(v_bytes,3)::bigint;
    exit when v_raw<v_limit;
  end loop;
  roll:=(v_raw%chance_total)::integer;
  for index_no in 1..8 loop
    cursor_value:=cursor_value+greatest(0,least(10000,coalesce((cfg->('chance_'||ids[index_no]))::integer,defaults[index_no])));
    if roll<cursor_value then outcome:=ids[index_no]; exit; end if;
  end loop;
  mult:=greatest(1,least(1000,coalesce((cfg->('mult_'||outcome))::numeric,case outcome when 'chicken' then 45 when 'octopus' then 25 when 'fish' then 15 when 'meat' then 15 else 5 end)));
  select coalesce(sum(amount),0)*mult into win_amount from jsonb_to_recordset(p_bets) as x(selection text,amount bigint) where selection=outcome;
  update public.profiles set coins=coins-total+win_amount,updated_at=now() where id=actor returning coins into balance_now;
  insert into public.farm_wheel_rounds(user_id,idempotency_key,bets,outcome,staked,payout) values(actor,p_idempotency_key,p_bets,outcome,total,win_amount) returning id into result_id;
  insert into public.coin_ledger(sender_id,recipient_id,amount,kind) values(actor,actor,total,'farm_wheel_bet');
  if win_amount>0 then insert into public.coin_ledger(sender_id,recipient_id,amount,kind) values(actor,actor,win_amount,'farm_wheel_win'); end if;
  return jsonb_build_object('round_id',result_id,'balance',balance_now,'staked',total,'won',win_amount,'outcome',outcome,'duplicate',false);
end $$;
revoke all on function private.farm_wheel_play_round_core(jsonb,text) from public,anon,authenticated;
grant usage on schema private to authenticated;
grant execute on function private.farm_wheel_play_round_core(jsonb,text) to authenticated;
create or replace function public.farm_wheel_play_round(p_bets jsonb,p_idempotency_key text)
returns jsonb language sql security invoker set search_path=pg_catalog,public,private as $farmwheel$
  select private.farm_wheel_play_round_core(p_bets,p_idempotency_key);
$farmwheel$;
revoke all on function public.farm_wheel_play_round(jsonb,text) from public,anon;
grant execute on function public.farm_wheel_play_round(jsonb,text) to authenticated;

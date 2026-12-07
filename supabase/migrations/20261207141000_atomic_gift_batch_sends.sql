-- Atomic multi-recipient gift sends: one request, one transaction, all-or-nothing.
create or replace function public.send_catalog_gift_batch(
  p_catalog_id uuid,
  p_receiver_ids uuid[],
  p_room_id uuid,
  p_quantity integer default 1,
  p_batch_id uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  receiver uuid;
  idx integer := 0;
  total integer;
  batch_id uuid := coalesce(p_batch_id, gen_random_uuid());
  results jsonb := '[]'::jsonb;
begin
  if actor is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_receiver_ids is null or cardinality(p_receiver_ids) < 1 or cardinality(p_receiver_ids) > 100 then
    raise exception 'عدد المستلمين غير صحيح';
  end if;
  if array_position(p_receiver_ids, null) is not null then raise exception 'قائمة المستلمين غير صحيحة'; end if;
  if (select count(distinct x) from unnest(p_receiver_ids) x) <> cardinality(p_receiver_ids) then
    raise exception 'يوجد مستلم مكرر';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 520 then raise exception 'كمية غير صحيحة'; end if;
  total := cardinality(p_receiver_ids);

  foreach receiver in array p_receiver_ids loop
    idx := idx + 1;
    results := results || jsonb_build_array(
      public.send_catalog_gift(p_catalog_id, receiver, p_room_id, p_quantity, batch_id, idx, total)
    );
  end loop;

  return jsonb_build_object('ok', true, 'batch_id', batch_id, 'sent_count', total, 'results', results);
end;
$$;

create or replace function public.send_owned_catalog_gift_batch(
  p_catalog_id uuid,
  p_receiver_ids uuid[],
  p_room_id uuid,
  p_quantity integer default 1
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  receiver uuid;
  total integer;
  results jsonb := '[]'::jsonb;
begin
  if actor is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_receiver_ids is null or cardinality(p_receiver_ids) < 1 or cardinality(p_receiver_ids) > 100 then
    raise exception 'عدد المستلمين غير صحيح';
  end if;
  if array_position(p_receiver_ids, null) is not null then raise exception 'قائمة المستلمين غير صحيحة'; end if;
  if (select count(distinct x) from unnest(p_receiver_ids) x) <> cardinality(p_receiver_ids) then
    raise exception 'يوجد مستلم مكرر';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 520 then raise exception 'كمية غير صحيحة'; end if;
  total := cardinality(p_receiver_ids);

  foreach receiver in array p_receiver_ids loop
    results := results || jsonb_build_array(
      public.send_owned_catalog_gift(p_catalog_id, receiver, p_room_id, p_quantity)
    );
  end loop;

  return jsonb_build_object('ok', true, 'sent_count', total, 'results', results);
end;
$$;

revoke all on function public.send_catalog_gift_batch(uuid,uuid[],uuid,integer,uuid) from public, anon;
revoke all on function public.send_owned_catalog_gift_batch(uuid,uuid[],uuid,integer) from public, anon;
grant execute on function public.send_catalog_gift_batch(uuid,uuid[],uuid,integer,uuid) to authenticated;
grant execute on function public.send_owned_catalog_gift_batch(uuid,uuid[],uuid,integer) to authenticated;

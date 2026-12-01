-- Profile country drives the room flag; gift batches carry presentation metadata.
DO $$
DECLARE v text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='app_action'
  LIMIT 1;
  v := replace(v,
    'update public.profiles set name=coalesce(nullif(payload->>''name'',''''),name),display_name=coalesce(nullif(payload->>''name'',''''),display_name),bio=coalesce(payload->>''bio'',bio),avatar_url=coalesce(payload->>''avatar'',avatar_url),updated_at=now() where id=actor;',
    'update public.profiles set name=coalesce(nullif(payload->>''name'',''''),name),display_name=coalesce(nullif(payload->>''name'',''''),display_name),bio=coalesce(payload->>''bio'',bio),avatar_url=coalesce(payload->>''avatar'',avatar_url),country=coalesce(nullif(payload->>''country'',''''),country),updated_at=now() where id=actor;');
  EXECUTE v;
END $$;

DO $$
DECLARE v text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='send_catalog_gift'
    AND pg_get_function_identity_arguments(p.oid)='p_catalog_id uuid, p_receiver_id uuid, p_room_id uuid, p_quantity integer'
  LIMIT 1;
  IF v IS NOT NULL THEN
    v := replace(v,
      'public.send_catalog_gift(p_catalog_id uuid, p_receiver_id uuid, p_room_id uuid, p_quantity integer DEFAULT 1)',
      'public.send_catalog_gift(p_catalog_id uuid, p_receiver_id uuid, p_room_id uuid, p_quantity integer DEFAULT 1, p_batch_id uuid DEFAULT NULL, p_batch_index integer DEFAULT 1, p_batch_total integer DEFAULT 1)');
    v := replace(v,
      'if p_quantity is null or p_quantity < 1 or p_quantity > 520 then raise exception ''كمية غير صحيحة''; end if;',
      'if p_quantity is null or p_quantity < 1 or p_quantity > 520 then raise exception ''كمية غير صحيحة''; end if;
  if p_batch_total < 1 or p_batch_total > 100 or p_batch_index < 1 or p_batch_index > p_batch_total then raise exception ''بيانات الإرسال المتعدد غير صحيحة''; end if;');
    v := replace(v,
      'coalesce(v_metadata,''{}''::jsonb)||jsonb_build_object(''lucky_enabled'',v_lucky_enabled,''lucky_chance_percent'',v_lucky_chance,''lucky_return_percent'',v_lucky_return)',
      'coalesce(v_metadata,''{}''::jsonb)||jsonb_build_object(''lucky_enabled'',v_lucky_enabled,''lucky_chance_percent'',v_lucky_chance,''lucky_return_percent'',v_lucky_return,''batch_id'',coalesce(p_batch_id::text,''''),''batch_index'',p_batch_index,''batch_total'',p_batch_total)');
    v := replace(v,
      '''lucky_return_percent'',v_lucky_return);',
      '''lucky_return_percent'',v_lucky_return,''batch_id'',p_batch_id,''batch_index'',p_batch_index,''batch_total'',p_batch_total);');
    EXECUTE v;
  END IF;
END $$;

GRANT EXECUTE ON FUNCTION public.app_action(text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_catalog_gift(uuid,uuid,uuid,integer,uuid,integer,integer) TO authenticated;
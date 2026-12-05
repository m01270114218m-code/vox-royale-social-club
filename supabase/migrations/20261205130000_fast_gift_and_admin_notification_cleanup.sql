-- Remove the global catalog-row lock from gift sends. The catalog row is read-only
-- during sending; the sender balance UPDATE remains the concurrency-safe debit.
DO $$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_functiondef('public.send_catalog_gift(uuid,uuid,uuid,integer,uuid,integer,integer)'::regprocedure)
  INTO v_definition;
  IF v_definition IS NULL OR position('for update of c' in lower(v_definition)) = 0 THEN
    RAISE EXCEPTION 'Expected gift catalog lock was not found; refusing an unsafe rewrite';
  END IF;
  v_definition := replace(v_definition, 'for update of c;', ';');
  IF position('for update of c' in lower(v_definition)) > 0 THEN
    RAISE EXCEPTION 'Gift catalog lock removal did not complete';
  END IF;
  EXECUTE v_definition;
END;
$$;

-- Admin-only deletion by inbox category. User rows and unrelated categories
-- are never touched by this operation.
CREATE OR REPLACE FUNCTION public.admin_delete_app_notifications(p_kind text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted bigint;
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'غير مصرح لك بمسح الرسائل';
  END IF;
  IF p_kind NOT IN ('notification', 'official', 'reward') THEN
    RAISE EXCEPTION 'قسم الرسائل غير صحيح';
  END IF;

  DELETE FROM public.app_notifications
  WHERE kind = p_kind;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  INSERT INTO public.admin_audit(actor, action, target)
  VALUES (v_actor, 'delete_notifications:' || p_kind, v_deleted::text);

  RETURN jsonb_build_object('ok', true, 'deleted', v_deleted, 'kind', p_kind);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_app_notifications(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_app_notifications(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_app_notifications(text) TO authenticated;

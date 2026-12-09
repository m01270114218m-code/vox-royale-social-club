-- Cache auth/JWT/admin helper calls once per statement instead of once per row.
-- This preserves each policy's predicate while reducing per-row function work.
do $block$
declare
  p record;
  v_using text;
  v_check text;
  v_sql text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (
        coalesce(qual, '') ilike '%auth.uid()%'
        or coalesce(with_check, '') ilike '%auth.uid()%'
        or coalesce(qual, '') ilike '%auth.jwt()%'
        or coalesce(with_check, '') ilike '%auth.jwt()%'
        or coalesce(qual, '') ilike '%is_app_admin()%'
        or coalesce(with_check, '') ilike '%is_app_admin()%'
        or coalesce(qual, '') ilike '%is_app_super_admin()%'
        or coalesce(with_check, '') ilike '%is_app_super_admin()%'
        or coalesce(qual, '') ilike '%has_role(%'
        or coalesce(with_check, '') ilike '%has_role(%'
      )
  loop
    v_using := p.qual;
    v_check := p.with_check;

    if v_using is not null then
      v_using := replace(v_using,
        'has_role(( SELECT auth.uid() AS uid), ''admin''::text)',
        '(SELECT public.has_role(( SELECT auth.uid() AS uid), ''admin''::text))');
      v_using := replace(v_using, 'is_app_admin()', '(SELECT public.is_app_admin())');
      v_using := replace(v_using, 'is_app_super_admin()', '(SELECT public.is_app_super_admin())');
      v_using := replace(v_using, 'auth.uid()', '(SELECT auth.uid())');
      v_using := replace(v_using, 'auth.jwt()', '(SELECT auth.jwt())');
    end if;

    if v_check is not null then
      v_check := replace(v_check,
        'has_role(( SELECT auth.uid() AS uid), ''admin''::text)',
        '(SELECT public.has_role(( SELECT auth.uid() AS uid), ''admin''::text))');
      v_check := replace(v_check, 'is_app_admin()', '(SELECT public.is_app_admin())');
      v_check := replace(v_check, 'is_app_super_admin()', '(SELECT public.is_app_super_admin())');
      v_check := replace(v_check, 'auth.uid()', '(SELECT auth.uid())');
      v_check := replace(v_check, 'auth.jwt()', '(SELECT auth.jwt())');
    end if;

    v_sql := format('ALTER POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
    if v_using is not null then
      v_sql := v_sql || format(' USING (%s)', v_using);
    end if;
    if v_check is not null then
      v_sql := v_sql || format(' WITH CHECK (%s)', v_check);
    end if;
    execute v_sql;
  end loop;
end;
$block$;

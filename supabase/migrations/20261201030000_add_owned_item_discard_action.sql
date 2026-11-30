-- Let a signed-in user permanently remove an expired or unpublished item from their own bag.
do $$
declare
  v text;
  needle text := 'elsif action=''transfer'' then';
  replacement text := $branch$
elsif action='discard_item' then
  delete from public.user_items
  where id=(payload->>'id')::uuid
    and user_id=actor;
  if not found then
    raise exception 'العنصر غير موجود في حقيبتك';
  end if;
$branch$ || needle;
begin
  v := pg_get_functiondef('public.app_action(text,jsonb)'::regprocedure);
  if position(needle in v)=0 then
    raise exception 'Could not locate transfer branch in app_action';
  end if;
  if position('action=''discard_item''' in v)=0 then
    v := replace(v, needle, replacement);
    execute v;
  end if;
end $$;

-- The legacy admin level editor sends only the XP level now. Preserve a member's
-- current VIP membership and expiry when that action does not include a VIP field.
do $$
declare
  fn text := pg_get_functiondef('public.app_action(text,jsonb)'::regprocedure);
  old_validation text := $old$if coalesce((payload->>'vip')::integer,0) not between 0 and 12 then raise exception 'قيمة VIP غير صحيحة'; end if;$old$;
  new_validation text := $new$if payload ? 'vip' and (payload->>'vip')::integer not between 0 and 6 then raise exception 'قيمة VIP غير صحيحة'; end if;$new$;
  old_vip text := $old$vip=coalesce((payload->>'vip')::integer,0),$old$;
  new_vip text := $new$vip=case when payload ? 'vip' then (payload->>'vip')::integer else vip end,$new$;
  old_expiry text := $old$vip_until=case
            when coalesce((payload->>'vip')::integer,0)=0 then null
            when coalesce((payload->>'days')::integer,0)>0 then now()+make_interval(days=>(payload->>'days')::integer)
            else null
          end$old$;
  new_expiry text := $new$vip_until=case when payload ? 'vip' then case
            when (payload->>'vip')::integer=0 then null
            when coalesce((payload->>'days')::integer,0)>0 then now()+make_interval(days=>(payload->>'days')::integer)
            else null
          end else vip_until end$new$;
begin
  if position(old_validation in fn)=0 or position(old_vip in fn)=0 or position(old_expiry in fn)=0 then
    raise exception 'VIP levels action SQL pattern did not match; no function was changed';
  end if;
  fn := replace(fn, old_validation, new_validation);
  fn := replace(fn, old_vip, new_vip);
  fn := replace(fn, old_expiry, new_expiry);
  execute fn;
end $$;

-- Legacy accounts with VIP values above six are treated as VIP6 in the new
-- six-tier catalog. The profile row is not rewritten until the member renews.
do $$
declare
  fn text := pg_get_functiondef('public.purchase_vip(integer)'::regprocedure);
  old_select text := $old$select coalesce(vip,0),vip_until into current_level,current_expiry$old$;
  new_select text := $new$select least(6,coalesce(vip,0)),vip_until into current_level,current_expiry$new$;
begin
  if position(old_select in fn)=0 then raise exception 'VIP purchase current-level query pattern did not match'; end if;
  fn := replace(fn, old_select, new_select);
  execute fn;
end $$;

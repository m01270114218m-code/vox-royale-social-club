update public.app_settings s
set value = jsonb_set(
  coalesce(s.value,'{}'::jsonb),
  '{tiers}',
  (
    select jsonb_object_agg(level_key, tier_value || jsonb_build_object(
      'vip_id_start', coalesce(tier_value->'vip_id_start', to_jsonb(level_no*1000)),
      'vip_id_prefix', coalesce(tier_value->'vip_id_prefix', to_jsonb(''::text)),
      'vip_id_digits', coalesce(tier_value->'vip_id_digits', to_jsonb(4)),
      'force_special_id', coalesce(tier_value->'force_special_id', to_jsonb(true))
    ))
    from generate_series(1,6) as levels(level_no)
    cross join lateral (select level_no::text as level_key,coalesce(s.value->'tiers'->level_no::text,'{}'::jsonb) as tier_value) tier
  ),true
),updated_at=now()
where s.key='vip_tiers';
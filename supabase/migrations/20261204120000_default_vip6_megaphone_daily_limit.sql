update public.app_settings s
set value=jsonb_set(s.value,'{tiers}',jsonb_set(s.value->'tiers','{6,megaphone_daily_limit}',coalesce(s.value->'tiers'->'6'->'megaphone_daily_limit','3'::jsonb),true),true),
updated_at=now()
where s.key='vip_tiers';
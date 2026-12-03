update public.app_settings
set value=jsonb_set(value,'{tiers,6,megaphone_daily_limit}','3'::jsonb,true),updated_at=now()
where key='vip_tiers' and coalesce((value->'tiers'->'6'->>'megaphone_daily_limit')::integer,0)=0;
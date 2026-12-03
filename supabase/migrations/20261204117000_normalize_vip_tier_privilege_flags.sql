update public.app_settings s
set value=jsonb_set(s.value,'{tiers}',(
  select jsonb_object_agg(level_key,tier_value||jsonb_build_object(
    'privileges',
    jsonb_strip_nulls(jsonb_build_object(
      'birthday_gift',tier_value->'birthday_gift','room_priority',tier_value->'room_priority',
      'privilege_gift',tier_value->'privilege_gift','block_stranger_calls',tier_value->'block_stranger_calls',
      'store_discount',tier_value->'store_discount','stealth',tier_value->'stealth',
      'kick_guard',tier_value->'kick_guard','gif_background',tier_value->'gif_background',
      'gif_avatar',tier_value->'gif_avatar','rename',tier_value->'rename',
      'server_megaphone',tier_value->'server_megaphone','anti_ban',tier_value->'anti_ban'
    ))||coalesce(tier_value->'privileges','{}'::jsonb),
    'birthday_gift_count',coalesce(tier_value->'birthday_gift_count','1'::jsonb),
    'stealth_duration_minutes',coalesce(tier_value->'stealth_duration_minutes','60'::jsonb),
    'megaphone_daily_limit',coalesce(tier_value->'megaphone_daily_limit','0'::jsonb)
  ))
  from generate_series(1,6) as levels(level_no)
  cross join lateral (select level_no::text as level_key,coalesce(s.value->'tiers'->level_no::text,'{}'::jsonb) as tier_value) tier
),true),updated_at=now()
where s.key='vip_tiers';
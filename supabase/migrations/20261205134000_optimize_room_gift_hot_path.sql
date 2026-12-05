-- Scope room gift history scans to one room.
CREATE INDEX IF NOT EXISTS room_gift_events_room_id_idx
  ON public.room_gift_events (room_id);

-- Normal gifts do not need lucky-game settings. Avoid the extra settings read
-- and JSON parsing on the common gift-send path.
DO $$
DECLARE
  v_definition text;
  v_old text := $old$
 select coalesce(s.value,'{}'::jsonb) into v_cfg from public.app_settings s where s.key='room_gift_bars' limit 1;
 v_lucky_enabled:=coalesce((v_cfg->>'lucky_enabled')::boolean,true);
 v_lucky_chance:=greatest(0,least(100,coalesce((v_cfg->>'lucky_chance_percent')::numeric,30)));
 v_lucky_return:=greatest(0,least(100,coalesce((v_cfg->>'lucky_return_percent')::numeric,coalesce((v_cfg->>'lucky_rtp')::numeric,30))));
 if jsonb_typeof(v_cfg->'lucky_multipliers')='array' and jsonb_array_length(v_cfg->'lucky_multipliers')>0 then v_multipliers:=v_cfg->'lucky_multipliers'; end if;
$old$;
  v_new text := $new$
 if coalesce(v_metadata->>'type','')='lucky' then
   select coalesce(s.value,'{}'::jsonb) into v_cfg from public.app_settings s where s.key='room_gift_bars' limit 1;
   v_lucky_enabled:=coalesce((v_cfg->>'lucky_enabled')::boolean,true);
   v_lucky_chance:=greatest(0,least(100,coalesce((v_cfg->>'lucky_chance_percent')::numeric,30)));
   v_lucky_return:=greatest(0,least(100,coalesce((v_cfg->>'lucky_return_percent')::numeric,coalesce((v_cfg->>'lucky_rtp')::numeric,30))));
   if jsonb_typeof(v_cfg->'lucky_multipliers')='array' and jsonb_array_length(v_cfg->'lucky_multipliers')>0 then v_multipliers:=v_cfg->'lucky_multipliers'; end if;
 end if;
$new$;
BEGIN
  SELECT pg_get_functiondef('public.send_catalog_gift(uuid,uuid,uuid,integer,uuid,integer,integer)'::regprocedure)
  INTO v_definition;
  IF v_definition IS NULL OR position(v_old in v_definition)=0 THEN
    RAISE EXCEPTION 'Gift function body did not match expected settings block; refusing rewrite';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);
  IF position(v_old in v_definition)>0 THEN
    RAISE EXCEPTION 'Gift settings optimization did not complete';
  END IF;
  EXECUTE v_definition;
END;
$$;

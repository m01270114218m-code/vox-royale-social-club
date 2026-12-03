-- Keep admin XP-level edits from resetting a user's VIP membership.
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
  if position(old_validation in fn)>0 then fn:=replace(fn,old_validation,new_validation);
  elsif position(new_validation in fn)=0 then raise exception 'VIP validation patch pattern not found'; end if;
  if position(old_vip in fn)>0 then fn:=replace(fn,old_vip,new_vip);
  elsif position(new_vip in fn)=0 then raise exception 'VIP update patch pattern not found'; end if;
  if position(old_expiry in fn)>0 then fn:=replace(fn,old_expiry,new_expiry);
  elsif position(new_expiry in fn)=0 then raise exception 'VIP expiry patch pattern not found'; end if;
  execute fn;
end $$;

-- Legacy accounts above VIP6 are interpreted as VIP6 by the new catalog.
-- Existing profile values are left untouched until a member renews.
do $$
declare
  fn text := pg_get_functiondef('public.purchase_vip(integer)'::regprocedure);
  old_select text := $old$select coalesce(vip,0),vip_until into current_level,current_expiry$old$;
  new_select text := $new$select least(6,coalesce(vip,0)),vip_until into current_level,current_expiry$new$;
begin
  if position(old_select in fn)>0 then fn:=replace(fn,old_select,new_select);
  elsif position(new_select in fn)=0 then raise exception 'VIP purchase level patch pattern not found'; end if;
  execute fn;
end $$;

-- Hide and disable only the old VIP-linked catalog assets. Keep the six-tier
-- prices, subscription durations, privilege flags, and unique ID counters.
begin;
with vip_tier_values as (
  select tier.value as cfg
  from public.app_settings s
  cross join lateral jsonb_each(coalesce(s.value->'tiers','{}'::jsonb)) as tier(key,value)
  where s.key='vip_tiers'
), old_ids as (
  select distinct kv.value as id
  from vip_tier_values v
  cross join lateral jsonb_each_text(v.cfg) kv
  where kv.key = any(array[
    'badge_catalog_id','frame_catalog_id','entry_catalog_id','bubble_catalog_id',
    'seat_catalog_id','sid_catalog_id','vip_card_asset_id','vip_badge_asset_id',
    'vip_frame_asset_id','vip_mount_asset_id','vip_title_asset_id','vip_entrance_asset_id',
    'vip_entry_bar_asset_id','vip_chat_bubble_asset_id','vip_id_frame_asset_id'
  ])
    and kv.value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
)
update public.app_catalog c
set metadata = coalesce(c.metadata,'{}'::jsonb) || jsonb_build_object('vip_managed',true)
where c.id::text in (select id from old_ids)
   or c.asset_id::text in (select id from old_ids);

update public.user_items ui
set equipped=false
from public.app_catalog c
where c.id=ui.catalog_id
  and c.metadata->>'vip_managed'='true'
  and ui.equipped=true;

update public.app_settings s
set value = jsonb_set(
  s.value,
  '{tiers}',
  (
    select coalesce(jsonb_object_agg(tier.key,
      tier.value - array[
        'badge_catalog_id','frame_catalog_id','entry_catalog_id','bubble_catalog_id',
        'seat_catalog_id','sid_catalog_id','vip_gift_catalog_ids',
        'vip_card_asset_id','vip_badge_asset_id','vip_frame_asset_id','vip_mount_asset_id',
        'vip_title_asset_id','vip_entrance_asset_id','vip_entry_bar_asset_id','vip_chat_bubble_asset_id',
        'vip_id_frame_asset_id','vip_id_color','force_frame','force_entry','force_bubble',
        'force_special_id','special_seat','protect_ban','protect_kick','protect_down','protect_mute'
      ]
    ), '{}'::jsonb)
    from jsonb_each(coalesce(s.value->'tiers','{}'::jsonb)) tier(key,value)
  )
)
where s.key='vip_tiers';

delete from public.app_settings where key='vip_protection';

do $$
declare fn text := pg_get_functiondef('public.vip_has_privilege(uuid,text)'::regprocedure);
begin
  if position('coalesce(p.vip,0) between 1 and 6' in fn)>0 then
    fn:=replace(fn,'coalesce(p.vip,0) between 1 and 6','coalesce(p.vip,0) >= 1');
  elsif position('coalesce(p.vip,0) >= 1' in fn)=0 then
    raise exception 'VIP privilege compatibility patch pattern not found';
  end if;
  execute fn;
end $$;
commit;

-- VIP6 anti-ban protection uses the new privilege key, not the retired
-- vip_protection settings or old 12-level thresholds.
do $$
declare
 fn text := pg_get_functiondef('public.moderate_room_ban(uuid,uuid,boolean)'::regprocedure);
 old_block text := $old$ select coalesce(s.value,'{}'::jsonb) into cfg from public.app_settings s where s.key='vip_protection' limit 1;
 select coalesce(s.value,'{}'::jsonb) into tiers_cfg from public.app_settings s where s.key='vip_tiers' limit 1;
 min_vip:=greatest(1,least(100,coalesce((cfg->>'min_vip')::integer,10)));
 select p.vip,p.vip_until into target_vip,target_until from public.profiles p where p.id=p_user_id;
 tier_cfg:=coalesce(tiers_cfg->'tiers'->(coalesce(target_vip,0)::text),'{}'::jsonb);
 protect_kick:=coalesce((tier_cfg->>'protect_kick')::boolean,(coalesce(target_vip,0)>=min_vip and coalesce((cfg->>'protect_kick')::boolean,true)),false);
 protect_ban:=coalesce((tier_cfg->>'protect_ban')::boolean,(coalesce(target_vip,0)>=min_vip and coalesce((cfg->>'protect_ban')::boolean,true)),false);$old$;
 new_block text := $new$ select p.vip,p.vip_until into target_vip,target_until from public.profiles p where p.id=p_user_id;$new$;
 old_check text := $old$if p_banned and not is_admin and coalesce(target_vip,0)>0 and (target_until is null or target_until>now()) and protect_ban then$old$;
 new_check text := $new$if p_banned and not is_admin and public.vip_has_privilege(p_user_id,'anti_ban') then$new$;
begin
 if position(old_block in fn)>0 then fn:=replace(fn,old_block,new_block);
 elsif position(new_block in fn)=0 then raise exception 'Room VIP ban guard patch pattern not found'; end if;
 if position(old_check in fn)>0 then fn:=replace(fn,old_check,new_check);
 elsif position(new_check in fn)=0 then raise exception 'Room VIP ban condition patch pattern not found'; end if;
 execute fn;
end $$;

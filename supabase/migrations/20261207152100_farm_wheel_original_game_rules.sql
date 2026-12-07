insert into public.app_settings(setting_key,key,value,is_public)
values ('farm_wheel_game','farm_wheel_game',jsonb_build_object(
  'enabled',true,
  'chance_chicken',227,'chance_octopus',409,'chance_fish',682,'chance_meat',682,
  'chance_grapes',2000,'chance_lettuce',2000,'chance_corn',2000,'chance_strawberry',2000,
  'mult_chicken',45,'mult_octopus',25,'mult_fish',15,'mult_meat',15,
  'mult_grapes',5,'mult_lettuce',5,'mult_corn',5,'mult_strawberry',5
),true) on conflict do nothing;

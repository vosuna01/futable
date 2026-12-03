begin;
do $$ begin
 if (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='public.shop_command(uuid,text,jsonb)'::regprocedure) <> 'e572d21d28d982544a0f782281e941e8' then raise exception 'shop_command ha cambiado; revisa antes de aplicar';end if;
 if (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='public.shop_snapshot(uuid)'::regprocedure) <> 'c0f3ea739c45e4c002a64ef326586c58' then raise exception 'shop_snapshot ha cambiado; revisa antes de aplicar';end if;
 if (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='public.league_snapshot(uuid)'::regprocedure) <> 'bc52c27d70b2d725c583ff6717456583' then raise exception 'league_snapshot ha cambiado; revisa antes de aplicar';end if;
end $$;
alter table public.character_loadouts add column appearance jsonb;
alter table public.cosmetic_catalog add column reward_only boolean not null default false;
alter table public.cosmetic_catalog drop constraint cosmetic_catalog_slot_check;
alter table public.cosmetic_catalog add constraint cosmetic_catalog_slot_check check(slot in ('head','face','effect','base','shirt','shorts','boots','hands','celebration'));
create or replace function public._valid_character_appearance(a jsonb) returns boolean language plpgsql immutable set search_path='' as $f$
begin
 if jsonb_typeof(a) is distinct from 'object' then return false;end if;
 return coalesce((select count(*)=11 from jsonb_object_keys(a)) and a ?& array['version','face','skin','hairColor','hair','shirt','shorts','boots','number','eyes','beard']
 and a->'version'='1'::jsonb and a->>'face' in ('real','custom')
 and a->>'skin' in ('#f0c8ab','#ddb08d','#bc875f','#965f41','#68422f','#422c25')
 and a->>'hairColor' in ('#211a19','#50372b','#865234','#d6b36a','#b3b0ac','#af593b')
 and a->>'hair' in ('crop','swept','curls','long','bald')
 and a->>'shirt' in ('#1da099','#21193c','#f4f1e8','#a32944','#2352a1','#b0ca62')
 and a->>'shorts' in ('#1da099','#21193c','#f4f1e8','#a32944','#2352a1','#b0ca62')
 and a->>'boots' in ('#1da099','#21193c','#f4f1e8','#a32944','#2352a1','#b0ca62')
 and jsonb_typeof(a->'number')='number' and a->>'number' ~ '^(0|[1-9][0-9]?)$'
 and a->>'eyes' in ('brown','green','blue') and jsonb_typeof(a->'beard')='boolean',false);
end $f$;
alter table public.character_loadouts add constraint appearance_valid check(appearance is null or public._valid_character_appearance(appearance));
-- Previous published league, relative to the current active league. Cup results do not grant league VIPs.
create function public._character_rewards(lid uuid,pid uuid) returns jsonb language sql stable security definer set search_path='' as $$
 with current_season as (select starts_at from public.seasons where league_id=lid and status='active' and competition_kind='league' order by starts_at desc,id limit 1),
 previous as (select id from public.seasons where league_id=lid and status='closed' and competition_kind='league' and starts_at<(select starts_at from current_season) order by starts_at desc,id limit 1),
 awards as (select a from public.season_honours h cross join lateral jsonb_array_elements(h.awards) a where h.league_id=lid and h.season_id=(select id from previous) and exists(select 1 from jsonb_array_elements(a->'players') p where p->>'id'=pid::text))
 select coalesce(jsonb_agg(distinct v.id),'[]'::jsonb) from awards join (values('Campeón de liga','vip-gold'),('Subcampeón de liga','vip-silver'),('Tercer puesto','vip-bronze'),('Bota de Oro','vip-boots'),('Mejor defensa','vip-gloves')) v(title,id) on a->>'title'=v.title
$$;
create function public._character_items(lid uuid,pid uuid,items jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(x),'[]'::jsonb) from jsonb_array_elements(items) x join public.cosmetic_catalog c on c.id=x#>>'{}' where not c.reward_only or public._character_rewards(lid,pid) ? c.id
$$;
create or replace function public.shop_snapshot(p_league uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$declare pid uuid;rewards jsonb;begin
 if public.member_role(p_league) is null then raise exception 'Sin acceso' using errcode='42501';end if;
 select id into pid from public.players where league_id=p_league and account_id=auth.uid() and active;
 rewards:=public._character_rewards(p_league,pid);
 return jsonb_build_object('player_id',pid,'catalog',coalesce((select jsonb_agg(c order by cost,id) from public.cosmetic_catalog c where c.enabled or c.reward_only or exists(select 1 from public.cosmetic_inventory i where i.item_id=c.id and i.league_id=p_league and i.user_id=auth.uid())),'[]'::jsonb),
 'owned',coalesce((select jsonb_agg(item_id) from public.cosmetic_inventory where league_id=p_league and user_id=auth.uid()),'[]'::jsonb)||rewards,
 'rewards',rewards,'appearance',(select appearance from public.character_loadouts where player_id=pid),
 'equipped',public._character_items(p_league,pid,coalesce((select items from public.character_loadouts where player_id=pid),'[]'::jsonb)));end $$;
CREATE OR REPLACE FUNCTION public.shop_command(p_league uuid, p_action text, p_input jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare op uuid:=(p_input->>'operation_id')::uuid;prior public.coin_actions;pid uuid;s public.seasons;w uuid;item public.cosmetic_catalog;items jsonb; payload jsonb:=jsonb_build_object('action','shop.'||p_action,'input',p_input);
begin
 if public.member_role(p_league) is null or public.member_role(p_league)='scoreboard' then raise exception 'Necesitas una cuenta de jugador' using errcode='42501';end if;
 if op is null then raise exception 'Falta identificador de operación';end if;
 perform 1 from public.leagues where id=p_league for update;
 select * into prior from public.coin_actions where id=op;
 if found then if prior.actor_id<>auth.uid() or prior.league_id<>p_league or prior.payload<>payload then raise exception 'Operación distinta';end if;return;end if;
 select id into pid from public.players where league_id=p_league and account_id=auth.uid() and active;
 if pid is null then raise exception 'Necesitas tu propia ficha';end if;
 if p_action='buy' then
  select * into item from public.cosmetic_catalog where id=p_input->>'item_id' and enabled and not reward_only for share;
  if item.id is null or item.cost is distinct from (p_input->>'expected_cost')::int then raise exception 'El precio ha cambiado. Revisa la compra';end if;
  if item.collection_key<>'original' and not coalesce((p_input->'supported_items') ? item.id,false) then raise exception 'Actualiza FutABLE para probar y comprar esta pieza';end if;
  select * into s from public.seasons where id=(p_input->>'season_id')::uuid and league_id=p_league and status='active' for share;
  if s.id is null or s.rating_epoch is null or not coalesce((select enabled from public.coin_settings where league_id=p_league),false) then raise exception 'Elige un bolsillo activo de Liga o Copa';end if;
  if exists(select 1 from public.cosmetic_inventory where league_id=p_league and user_id=auth.uid() and item_id=item.id) then raise exception 'Ya tienes este accesorio';end if;
  w:=public._coin_wallet(p_league,s.id,pid);perform 1 from public.coin_wallets where id=w for update;
  if (select balance from public.coin_wallets where id=w)<item.cost then raise exception 'Coins insuficientes';end if;
  perform public._coin_delta(w,-item.cost,'shop',op);
  insert into public.cosmetic_inventory(league_id,user_id,item_id,wallet_id,cost,operation_id) values(p_league,auth.uid(),item.id,w,item.cost,op);
 elsif p_action='equip' then
  items:=p_input->'items';
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)>9 then raise exception 'Conjunto inválido';end if;
  if (select count(distinct c.slot) from jsonb_array_elements_text(items) x join public.cosmetic_catalog c on c.id=x.value where exists(select 1 from public.cosmetic_inventory i where i.item_id=c.id and i.league_id=p_league and i.user_id=auth.uid()) or public._character_rewards(p_league,pid) ? c.id)<>jsonb_array_length(items) then raise exception 'Solo puedes equipar accesorios tuyos, uno por categoría';end if;
  if p_input ? 'appearance' and not public._valid_character_appearance(p_input->'appearance') then raise exception 'Aspecto inválido';end if;
  if p_input->'appearance'->>'face'='real' and not exists(select 1 from public.character_assets where player_id=pid) then raise exception 'Tu cara real todavía no está preparada; elige Crear mi rostro';end if;
  insert into public.character_loadouts(league_id,player_id,items,appearance) values(p_league,pid,items,p_input->'appearance') on conflict(player_id) do update set items=excluded.items,appearance=coalesce(excluded.appearance,public.character_loadouts.appearance),updated_at=now();
 else raise exception 'Acción de tienda desconocida';end if;
 insert into public.coin_actions(id,league_id,actor_id,payload) values(op,p_league,auth.uid(),payload);
 insert into public.audit_log(league_id,actor_id,action,entity_id,after_data) values(p_league,auth.uid(),'shop.'||p_action,op,p_input);
end $function$
;

alter function public.league_snapshot(uuid) rename to _league_snapshot_before_modular;
create function public.league_snapshot(p_league uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$declare result jsonb;begin
 result:=public._league_snapshot_before_modular(p_league);
 return result||jsonb_build_object('appearances',coalesce((select jsonb_object_agg(player_id,appearance) from public.character_loadouts where league_id=p_league and appearance is not null),'{}'::jsonb),
 'loadouts',coalesce((select jsonb_object_agg(player_id,public._character_items(p_league,player_id,items)) from public.character_loadouts where league_id=p_league),'{}'::jsonb));end $$;
revoke all on function public._valid_character_appearance(jsonb),public._character_rewards(uuid,uuid),public._character_items(uuid,uuid,jsonb),public._league_snapshot_before_modular(uuid) from public,anon,authenticated;
revoke all on function public.shop_snapshot(uuid),public.shop_command(uuid,text,jsonb),public.league_snapshot(uuid) from public,anon;
grant execute on function public.shop_snapshot(uuid),public.shop_command(uuid,text,jsonb),public.league_snapshot(uuid) to authenticated;
insert into public.cosmetic_catalog(id,name,slot,cost,enabled,collection_key,introduced_on,reward_only) values
 ('shirt-striker','Camiseta Striker','shirt',75,false,'modular-2026','2026-12-03',false),
 ('shirt-heritage','Camiseta Heritage','shirt',85,false,'modular-2026','2026-12-03',false),
 ('shorts-pro','Pantalón Pro','shorts',55,false,'modular-2026','2026-12-03',false),
 ('boots-velocity','Botas Velocity','boots',70,false,'modular-2026','2026-12-03',false),
 ('celebration-salute','La reverencia','celebration',60,false,'modular-2026','2026-12-03',false),
 ('celebration-spin','Vuelta de rey','celebration',100,false,'modular-2026','2026-12-03',false),
 ('celebration-heart','Doble bote','celebration',80,false,'modular-2026','2026-12-03',false),
 ('vip-boots','Botas de Oro','boots',1,false,'honours','2026-12-03',true),
 ('vip-gloves','Insignia Guante de Oro','hands',1,false,'honours','2026-12-03',true),
 ('vip-gold','Corona de Oro','head',1,false,'honours','2026-12-03',true),
 ('vip-silver','Corona de Plata','head',1,false,'honours','2026-12-03',true),
 ('vip-bronze','Corona de Bronce','head',1,false,'honours','2026-12-03',true);
commit;

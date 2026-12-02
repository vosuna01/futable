begin;
do $$ begin
 if (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='public.shop_snapshot(uuid)'::regprocedure) <> '410c89279d1989019b9f5b603c64ad8c' then raise exception 'shop_snapshot ha cambiado; revisa la migración semanal';end if;
end $$;
alter table public.cosmetic_catalog add column collection_key text not null default 'original';
alter table public.cosmetic_catalog add column introduced_on date;
insert into public.cosmetic_catalog(id,name,slot,cost,enabled,collection_key,introduced_on) values
 ('visor-cordoba','Visor Córdoba','face',65,false,'2026-12-02-cordoba','2026-12-02'),
 ('orbit-cordoba','Órbita de pista','effect',90,false,'2026-12-02-cordoba','2026-12-02'),
 ('base-cordoba','Base Córdoba','base',110,false,'2026-12-02-cordoba','2026-12-02');
-- New stock starts disabled. Activate the selection only after the client is deployed.
-- An owned retired piece remains in its owner's catalogue and is still equippable.
create or replace function public.shop_snapshot(p_league uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$declare pid uuid;begin
 if public.member_role(p_league) is null then raise exception 'Sin acceso' using errcode='42501';end if;
 select id into pid from public.players where league_id=p_league and account_id=auth.uid() and active;
 return jsonb_build_object('player_id',pid,'catalog',coalesce((select jsonb_agg(c order by cost,id) from public.cosmetic_catalog c where c.enabled or exists(select 1 from public.cosmetic_inventory i where i.item_id=c.id and i.league_id=p_league and i.user_id=auth.uid())),'[]'::jsonb),
 'owned',coalesce((select jsonb_agg(item_id) from public.cosmetic_inventory where league_id=p_league and user_id=auth.uid()),'[]'::jsonb),
 'equipped',coalesce((select items from public.character_loadouts where player_id=pid),'[]'::jsonb));end $$;
revoke all on function public.shop_snapshot(uuid) from public,anon;
grant execute on function public.shop_snapshot(uuid) to authenticated;
do $$ begin if (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='public.shop_command(uuid,text,jsonb)'::regprocedure) <> '24b70145d6cda667c5a2ea5fc1506c7d' then raise exception 'shop_command ha cambiado; revisa la migración semanal';end if;end $$;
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
  select * into item from public.cosmetic_catalog where id=p_input->>'item_id' and enabled for share;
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
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)>4 then raise exception 'Conjunto inválido';end if;
  if (select count(distinct c.slot) from jsonb_array_elements_text(items) x join public.cosmetic_catalog c on c.id=x.value join public.cosmetic_inventory i on i.item_id=c.id and i.league_id=p_league and i.user_id=auth.uid())<>jsonb_array_length(items) then raise exception 'Solo puedes equipar accesorios tuyos, uno por categoría';end if;
  insert into public.character_loadouts(league_id,player_id,items) values(p_league,pid,items) on conflict(player_id) do update set items=excluded.items,updated_at=now();
 else raise exception 'Acción de tienda desconocida';end if;
 insert into public.coin_actions(id,league_id,actor_id,payload) values(op,p_league,auth.uid(),payload);
 insert into public.audit_log(league_id,actor_id,action,entity_id,after_data) values(p_league,auth.uid(),'shop.'||p_action,op,p_input);
end $function$
;
revoke all on function public.shop_command(uuid,text,jsonb) from public,anon;
grant execute on function public.shop_command(uuid,text,jsonb) to authenticated;
commit;

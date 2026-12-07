begin;
-- Preserve the audited queue/series engine, and keep its entry point private.
alter function public.live_session_command(uuid,text,jsonb) rename to _live_before_afterwork;
revoke all on function public._live_before_afterwork(uuid,text,jsonb) from public,anon,authenticated;

create function public._cup_publish(sid uuid) returns void language plpgsql security definer set search_path='' as $$
declare s public.seasons; names jsonb; awards jsonb; topcoins bigint;
begin
 select * into s from public.seasons where id=sid and competition_kind='cup';
 if s.id is null or s.cup_result is null then return;end if;
 select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) into names from public.players where league_id=s.league_id and (s.cup_result->'players') ? id::text;
 awards:=jsonb_build_array(jsonb_build_object('title','Campeones de Copa','players',names));
 select max(public._wallet_competition_score(id)) into topcoins from public.coin_wallets where season_id=s.id;
 if topcoins is not null then
  select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.name) into names from public.coin_wallets w join public.players p on p.id=w.player_id where w.season_id=s.id and public._wallet_competition_score(w.id)=topcoins;
  awards:=awards||jsonb_build_array(jsonb_build_object('title','Ludópata de Copa','players',names));
 end if;
 insert into public.season_honours(season_id,league_id,awards,published_by) values(s.id,s.league_id,awards,auth.uid())
 on conflict(season_id) do update set awards=excluded.awards;
end $$;
revoke all on function public._cup_publish(uuid) from public,anon,authenticated;

create function public.live_session_command(p_league uuid,p_action text,p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare k public.live_sessions; s public.seasons; result jsonb; r text;
begin
 perform 1 from public.leagues where id=p_league for update;
 r:=public.member_role(p_league);
 if r is null then raise exception 'Acceso no autorizado' using errcode='42501';end if;
 select * into k from public.live_sessions where league_id=p_league and status='active';
 -- Old scoreboard clients can retain a league season ID. Resolve ONLY their
 -- exact active session; never accept an old session or bypass revision checks.
 if r='scoreboard' and p_action in ('goal','result','start','assign','undo','target','prefer','replace','close') and exists(select 1 from public.live_sessions where league_id=p_league and id=(p_input->>'session_id')::uuid) then
  p_input:=jsonb_set(p_input,'{season_id}',to_jsonb((select season_id::text from public.live_sessions where league_id=p_league and id=(p_input->>'session_id')::uuid)));
 end if;
 select * into s from public.seasons where id=k.season_id;
 if p_action='close' and s.competition_kind='cup' and s.cup_result is null and exists(select 1 from public.matches where season_id=s.id and status='valid') then
  raise exception 'Esta Copa ya tiene partidas. Jugad la final y entregad el trofeo antes de cerrarla';
 end if;
 result:=public._live_before_afterwork(p_league,p_action,p_input);
 if s.competition_kind='cup' then
  if p_action='result' then perform public._cup_publish(s.id);
  elsif p_action='undo' and (select cup_result is null from public.seasons where id=s.id) then
   delete from public.season_honours where season_id=s.id and s.status='active';
  end if;
 end if;
 return result;
end $$;
revoke all on function public.live_session_command(uuid,text,jsonb) from public,anon;
grant execute on function public.live_session_command(uuid,text,jsonb) to authenticated;

alter function public.competition_command(uuid,text,jsonb) rename to _competition_before_afterwork;
revoke all on function public._competition_before_afterwork(uuid,text,jsonb) from public,anon,authenticated;
-- The original close path must accept the trophy already published by the final.
do $$declare body text; needle text:='insert into public.season_honours(season_id,league_id,awards,published_by) values(s.id,p_league,awards,auth.uid());';begin
 select pg_get_functiondef('public._competition_before_afterwork(uuid,text,jsonb)'::regprocedure) into body;
 if position(needle in body)=0 then raise exception 'Unexpected competition function: review before applying';end if;
 execute replace(body,needle,replace(needle,';',' on conflict(season_id) do update set awards=excluded.awards;'));
end $$;
create function public.competition_command(p_league uuid,p_action text,p_input jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare s public.seasons; k public.live_sessions; sid uuid; oid uuid:=(p_input->>'operation_id')::uuid; prior public.operations;
 payload jsonb:=jsonb_build_object('competition_action',p_action,'input',p_input); st jsonb; roster jsonb; best int;
begin
 if public.member_role(p_league) is distinct from 'admin' then raise exception 'Solo el organizador' using errcode='42501';end if;
 if oid is null then raise exception 'Falta identificador de operación';end if;
 perform 1 from public.leagues where id=p_league for update;
 perform pg_advisory_xact_lock(hashtextextended(oid::text,0));
 select * into prior from public.operations where id=oid;
 if found then
  if prior.actor_id<>auth.uid() or prior.league_id<>p_league or prior.payload<>payload then raise exception 'Operación distinta';end if;
  return prior.result_id;
 end if;
 select * into s from public.seasons where id=(p_input->>'id')::uuid and league_id=p_league and competition_kind='cup' and status='active' for update;
 if p_action='cup.cancel' and exists(select 1 from public.matches where season_id=s.id and status='valid') then
  raise exception 'Una Copa con partidas necesita una final y sus campeones';
 end if;
 if p_action='cup.create' and exists(select 1 from public.seasons where league_id=p_league and competition_kind='cup' and status='active') then
  raise exception 'Termina la Copa abierta antes de crear otra';
 end if;
 if p_action not in ('cup.activate','cup.final') then
  sid:=public._competition_before_afterwork(p_league,p_action,p_input);
  if p_action='cup.create' then update public.seasons set ends_at=starts_at where id=sid;end if;
  return sid;
 end if;
 if s.id is null or s.cup_result is not null then raise exception 'No hay una Copa abierta sin final';end if;
 select * into k from public.live_sessions where league_id=p_league and status='active' for update;
 if k.id is distinct from (p_input->>'session_id')::uuid or k.revision is distinct from (p_input->>'revision')::int then raise exception 'La mesa ha cambiado. Revisa la competición antes de continuar';end if;
 if p_action='cup.activate' then
  if k.season_id=s.id then raise exception 'La mesa ya está en esta Copa';end if;
  if k.id is not null and ((k.state ? 'series') or coalesce((k.state#>>'{goals,red}')::int,0)+coalesce((k.state#>>'{goals,blue}')::int,0)>0) then raise exception 'Termina la partida de Liga antes de cambiar a Copa';end if;
  if exists(select 1 from public.seasons where id=k.season_id and competition_kind='cup') then raise exception 'Termina la Copa de la mesa antes de cambiar';end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',v,'since',0) order by ord),'[]'::jsonb) into roster from (
   select v,ord from jsonb_array_elements_text(jsonb_build_array(k.state#>>'{court,red,defender,id}',k.state#>>'{court,red,forward,id}',k.state#>>'{court,blue,defender,id}',k.state#>>'{court,blue,forward,id}')) with ordinality t(v,ord) where v is not null
   union all select v->>'id',ord+4 from jsonb_array_elements(coalesce(k.state->'queue','[]'::jsonb)) with ordinality t(v,ord)
  ) q;
  if k.id is not null then
   perform public.live_session_command(p_league,'close',jsonb_build_object('season_id',k.season_id,'session_id',k.id,'revision',k.revision,'operation_id',gen_random_uuid()));
  end if;
  st:=jsonb_build_object('round',0,'court',null,'goals',jsonb_build_object('red',0,'blue',0),'goal_log','[]'::jsonb,'played','{}'::jsonb,'queue',roster,'target',s.target);
  perform public.check_live(p_league,st);
  insert into public.live_sessions(league_id,season_id,owner_id,state) values(p_league,s.id,auth.uid(),st);
 else
  if k.season_id is distinct from s.id or jsonb_typeof(k.state->'court') is distinct from 'object' then raise exception 'Prepara las dos parejas en la mesa antes de la final';end if;
  if coalesce((k.state#>>'{goals,red}')::int,0)+coalesce((k.state#>>'{goals,blue}')::int,0)>0 or k.state ? 'series' then raise exception 'Marca la final antes del primer gol y de empezar una serie';end if;
  st:=k.state||jsonb_build_object('cup_final',true);
  best:=(p_input->>'best_of')::int;
  if best is not null then
   if best not in (3,5,7) then raise exception 'Serie inválida';end if;
   st:=st||jsonb_build_object('series',jsonb_build_object('best_of',best,'wins',jsonb_build_object('red',0,'blue',0)),'series_id',gen_random_uuid());
   insert into public.competition_series(id,league_id,season_id,session_id,best_of,court,is_final) values((st->>'series_id')::uuid,p_league,s.id,k.id,best,st->'court',true);
  end if;
  update public.live_sessions set state=st,revision=revision+1,last_match=null,last_before=null where id=k.id;
 end if;
 insert into public.operations values(oid,p_league,auth.uid(),payload,s.id,now());
 insert into public.audit_log(league_id,actor_id,action,entity_id,after_data) values(p_league,auth.uid(),'competition.'||p_action,s.id,p_input);
 return s.id;
end $$;
revoke all on function public.competition_command(uuid,text,jsonb) from public,anon;
grant execute on function public.competition_command(uuid,text,jsonb) to authenticated;
commit;

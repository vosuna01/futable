-- Apuestas por boletos: varias por partida, a ganador, marcador exacto y goles
-- de un jugador, combinables en un boleto cuya cuota es el producto de sus
-- selecciones. Añade la ruleta diaria y el autoveto.
--
-- Las cuotas se recalculan aquí: lo que manda es el servidor, no el cliente.
-- Las apuestas antiguas de `coin_bets` se conservan y se siguen liquidando.
begin;

-- El tope de coins pasa a ser por partida, repartible entre boletos.
create table public.coin_tickets (
 id uuid primary key default gen_random_uuid(),
 market_id uuid not null references public.coin_markets,
 wallet_id uuid not null references public.coin_wallets,
 stake int not null check(stake between 1 and 1000),
 odds numeric not null check(odds >= 1 and odds <= 50),
 returned bigint not null default 0,
 created_at timestamptz not null default now()
);
create index coin_tickets_market on public.coin_tickets(market_id);
create index coin_tickets_wallet on public.coin_tickets(wallet_id);

create table public.coin_ticket_legs (
 id uuid primary key default gen_random_uuid(),
 ticket_id uuid not null references public.coin_tickets on delete cascade,
 kind text not null check(kind in ('winner','score','scorer')),
 team text check(team in ('red','blue')),
 player_id uuid,
 line int check(line between 1 and 20),
 win_goals int check(win_goals between 0 and 99),
 lose_goals int check(lose_goals between 0 and 99),
 odds numeric not null check(odds >= 1 and odds <= 50),
 -- Cada tipo trae lo suyo y nada más, para que no queden selecciones a medias.
 check(case kind
  when 'winner' then team is not null and player_id is null and win_goals is null
  when 'score' then team is not null and win_goals is not null and lose_goals is not null and win_goals > lose_goals and player_id is null
  else player_id is not null and line is not null and team is null and win_goals is null end)
);
create index coin_legs_ticket on public.coin_ticket_legs(ticket_id);

-- Autoveto: lo pide la persona y solo lo levanta un administrador.
create table public.coin_exclusions (
 league_id uuid not null references public.leagues,
 player_id uuid not null,
 created_at timestamptz not null default now(),
 primary key(league_id,player_id),
 foreign key(league_id,player_id) references public.players(league_id,id)
);

-- Ruleta diaria: una tirada por persona y día, con el premio que salió.
create table public.coin_spins (
 id uuid primary key default gen_random_uuid(),
 wallet_id uuid not null references public.coin_wallets,
 day date not null,
 amount int not null check(amount between 0 and 1000),
 created_at timestamptz not null default now(),
 unique(wallet_id,day)
);

alter table public.coin_tickets enable row level security;
alter table public.coin_ticket_legs enable row level security;
alter table public.coin_exclusions enable row level security;
alter table public.coin_spins enable row level security;
grant select on public.coin_tickets,public.coin_ticket_legs,public.coin_exclusions,public.coin_spins to authenticated;

-- La cartera dice de quién es cada boleto; solo se ve lo propio.
create function public._coin_mine(w uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.coin_wallets cw
  join public.players p on p.league_id=cw.league_id and p.id=cw.player_id
  where cw.id=w and p.account_id=auth.uid())$$;
revoke all on function public._coin_mine(uuid) from public,anon;
-- Las políticas de abajo la llaman como el propio usuario, no como dueño.
grant execute on function public._coin_mine(uuid) to authenticated;

create policy tickets_read on public.coin_tickets for select to authenticated using(public._coin_mine(wallet_id));
create policy legs_read on public.coin_ticket_legs for select to authenticated
 using(exists(select 1 from public.coin_tickets t where t.id=ticket_id and public._coin_mine(t.wallet_id)));
create policy spins_read on public.coin_spins for select to authenticated using(public._coin_mine(wallet_id));
-- El veto lo ve quien lo pidió y quien puede levantarlo.
create policy exclusions_read on public.coin_exclusions for select to authenticated
 using(public.member_role(league_id)='admin'
  or exists(select 1 from public.players p where p.league_id=league_id and p.id=player_id and p.account_id=auth.uid()));

-- ---------------------------------------------------------------- cuotas ---

/** Cuota del marcador exacto: la decide cuánto marca el perdedor. */
create function public._coin_score_odds(p_league uuid,p_season uuid,wg int,lg int,win_prob numeric,target int)
returns numeric language plpgsql stable security definer set search_path='' as $$
declare played int; hits int; share numeric; begin
 if wg is null or lg is null or wg<=lg then raise exception 'El ganador marca más goles'; end if;
 if target is null or target<1 then raise exception 'Objetivo de goles no válido'; end if;
 select count(*) into played from public.matches
  where league_id=p_league and status='valid' and blue_score is not null and red_score is not null;
 select count(*) into hits from public.matches
  where league_id=p_league and status='valid' and blue_score is not null and red_score is not null
   and least(blue_score,red_score)=lg;
 -- Laplace sobre los goles posibles del perdedor, nunca sobre pares exactos:
 -- al cambiar el objetivo de la liga, los pares dejarían de existir y todo
 -- pagaría el tope.
 share:=(hits+1)::numeric/(played+target);
 return public._coin_price(greatest(0.005,share*win_prob));
end $$;

/** Cuota de que un jugador marque al menos `n` goles en la partida. */
create function public._coin_scorer_odds(p_league uuid,p_season uuid,p_player uuid,n int)
returns numeric language plpgsql stable security definer set search_path='' as $$
declare mine int; hits int; credited int; reached int; league_share numeric; weight numeric; share numeric; begin
 if n is null or n<1 then raise exception 'La línea mínima es un gol'; end if;
 -- Solo cuentan las partidas con goleadores anotados: antes no se guardaban.
 select count(*) into credited from public.matches m where m.league_id=p_league and m.status='valid'
  and exists(select 1 from public.match_scorers x where x.match_id=m.id);
 select count(*) into mine from public.matches m
  join public.match_participants mp on mp.match_id=m.id and mp.player_id=p_player
  where m.league_id=p_league and m.status='valid'
   and exists(select 1 from public.match_scorers x where x.match_id=m.id);
 select count(*) into hits from public.matches m
  join public.match_participants mp on mp.match_id=m.id and mp.player_id=p_player
  where m.league_id=p_league and m.status='valid'
   and (select coalesce(sum(s.goals),0) from public.match_scorers s where s.match_id=m.id and s.player_id=p_player)>=n;
 if mine>=5 then
  return public._coin_price((hits+1)::numeric/(mine+2));
 end if;
 select count(*) into reached from public.match_scorers s
  join public.matches m on m.id=s.match_id
  where m.league_id=p_league and m.status='valid' and s.goals>=n;
 league_share:=case when credited>0 then (reached+1)::numeric/(credited*4+2) else 1.0/(n+2) end;
 weight:=mine::numeric/5;
 share:=league_share*(1-weight)+case when mine>0 then hits::numeric/mine else 0 end*weight;
 return public._coin_price(least(0.9,greatest(0.02,share)));
end $$;

/** Probabilidad a cuota, con el mismo margen y los mismos topes que el resto. */
create function public._coin_price(prob numeric) returns numeric
language sql immutable set search_path='' as $$
 select least(50,greatest(1.05,round(1/(prob*1.08),2)))$$;

revoke all on function public._coin_score_odds(uuid,uuid,int,int,numeric,int),
 public._coin_scorer_odds(uuid,uuid,uuid,int),public._coin_price(numeric) from public,anon,authenticated;

-- ------------------------------------------------------------ liquidación ---

/** ¿Acertó la selección, vista la partida ya jugada? */
create function public._coin_leg_won(leg public.coin_ticket_legs,m public.matches) returns boolean
language sql stable security definer set search_path='' as $$
 select case leg.kind
  when 'winner' then m.winner=leg.team
  when 'score' then m.blue_score is not null and m.red_score is not null and m.winner=leg.team
   and greatest(m.blue_score,m.red_score)=leg.win_goals and least(m.blue_score,m.red_score)=leg.lose_goals
  else (select coalesce(sum(s.goals),0) from public.match_scorers s
        where s.match_id=m.id and s.player_id=leg.player_id)>=leg.line end$$;
revoke all on function public._coin_leg_won(public.coin_ticket_legs,public.matches) from public,anon,authenticated;

/** Un boleto paga solo si aciertan todas sus selecciones. */
create function public._coin_tickets_return(mk uuid,cancelled boolean) returns void
language plpgsql security definer set search_path='' as $$
declare t record; m public.matches; won boolean; desired bigint; begin
 select mt.* into m from public.matches mt join public.coin_markets k on k.match_id=mt.id where k.id=mk;
 for t in select * from public.coin_tickets where market_id=mk order by id loop
  if cancelled or m.id is null or m.status<>'valid' then
   desired:=t.stake;
  else
   select bool_and(public._coin_leg_won(l,m)) into won from public.coin_ticket_legs l where l.ticket_id=t.id;
   desired:=case when coalesce(won,false) then floor(t.stake*t.odds)::bigint else 0 end;
  end if;
  perform public._coin_delta(t.wallet_id,desired-t.returned,
   case when cancelled or m.id is null or m.status<>'valid' then 'refund' else 'payout' end,mk);
  update public.coin_tickets set returned=desired where id=t.id;
 end loop;
end $$;
revoke all on function public._coin_tickets_return(uuid,boolean) from public,anon,authenticated;

-- El reparto de siempre, más los boletos nuevos, en la misma transacción.
alter function public._coin_return(uuid,boolean,text) rename to _coin_return_bets_only;
revoke all on function public._coin_return_bets_only(uuid,boolean,text) from public,anon,authenticated;
create function public._coin_return(m uuid,cancelled boolean,win text) returns void
language plpgsql security definer set search_path='' as $$ begin
 perform public._coin_return_bets_only(m,cancelled,win);
 perform public._coin_tickets_return(m,cancelled);
end $$;
revoke all on function public._coin_return(uuid,boolean,text) from public,anon,authenticated;

-- ------------------------------------------------------------------ RPC ---

alter function public.coins_command(uuid,text,jsonb) rename to _coins_command_before_tickets;
revoke all on function public._coins_command_before_tickets(uuid,text,jsonb) from public,anon,authenticated;

create function public.coins_command(p_league uuid,p_action text,p_input jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare cfg public.coin_settings; s public.seasons; pid uuid; w uuid; mk public.coin_markets; ls public.live_sessions;
 sig jsonb; stake int; spent int; leg jsonb; kinds text[]:='{}'; total numeric:=1; quote numeric; tid uuid;
 win_prob numeric; prize int; roll numeric; today date; target uuid; begin
 if public.member_role(p_league) is null then raise exception 'Sin acceso' using errcode='42501'; end if;
 if p_action not in ('ticket','spin','exclude','allow') then
  perform public._coins_command_before_tickets(p_league,p_action,p_input); return;
 end if;
 perform 1 from public.leagues where id=p_league for update;
 select * into cfg from public.coin_settings where league_id=p_league;

 if p_action='allow' then
  if public.member_role(p_league)<>'admin' then raise exception 'Solo administradores' using errcode='42501'; end if;
  target:=(p_input->>'player_id')::uuid;
  delete from public.coin_exclusions where league_id=p_league and player_id=target;
  insert into public.audit_log(league_id,actor_id,action,entity_id,after_data)
   values(p_league,auth.uid(),'coins.allow',target,jsonb_build_object('player_id',target));
  return;
 end if;

 select id into pid from public.players where league_id=p_league and account_id=auth.uid() and active;
 if pid is null or public.member_role(p_league)='scoreboard' then raise exception 'Necesitas tu propia ficha de jugador'; end if;

 if p_action='exclude' then
  insert into public.coin_exclusions(league_id,player_id) values(p_league,pid) on conflict do nothing;
  insert into public.audit_log(league_id,actor_id,action,entity_id,after_data)
   values(p_league,auth.uid(),'coins.exclude',pid,jsonb_build_object('player_id',pid));
  return;
 end if;

 -- Apostar y girar quedan bloqueados mientras el veto siga puesto.
 if exists(select 1 from public.coin_exclusions where league_id=p_league and player_id=pid) then
  raise exception 'Tienes el autoveto activo. Pide a un administrador que lo levante';
 end if;
 select * into s from public.seasons where id=(p_input->>'season_id')::uuid and league_id=p_league and status='active';
 if s.id is null or not cfg.enabled then raise exception 'Coins no disponibles en esta temporada'; end if;
 w:=public._coin_wallet(p_league,s.id,pid);

 if p_action='spin' then
  today:=(now() at time zone 'Europe/Madrid')::date;
  if exists(select 1 from public.coin_spins where wallet_id=w and day=today) then
   raise exception 'Ya has girado la ruleta hoy';
  end if;
  roll:=random();
  -- Premios de la ruleta: lo pequeño sale casi siempre, lo gordo casi nunca.
  prize:=case when roll<0.40 then 1 when roll<0.70 then 2 when roll<0.87 then 3
              when roll<0.96 then 5 when roll<0.995 then 10 else 25 end;
  insert into public.coin_spins(wallet_id,day,amount) values(w,today,prize);
  perform public._coin_delta(w,prize,'spin',null);
  return;
 end if;

 -- ticket
 select * into mk from public.coin_markets where id=(p_input->>'market_id')::uuid and league_id=p_league and season_id=s.id;
 select * into ls from public.live_sessions where id=mk.session_id;
 sig:=public._coin_signature(ls.state,s.target);
 if mk.id is null or mk.status<>'open' or ls.status<>'active'
  or ls.revision is distinct from (p_input->>'revision')::int or sig<>mk.signature
  or greatest((ls.state#>>'{goals,red}')::int,(ls.state#>>'{goals,blue}')::int)>=(sig->>'target')::int then
  raise exception 'La partida ha cambiado. Actualiza antes de apostar';
 end if;
 if (mk.signature->'red') ? pid::text or (mk.signature->'blue') ? pid::text then
  raise exception 'Solo pueden apostar espectadores';
 end if;
 stake:=(p_input->>'stake')::int;
 if stake is null or stake<1 then raise exception 'Apuesta no válida'; end if;
 -- El tope es por partida: cuenta lo ya comprometido en boletos y apuestas.
 select coalesce(sum(x.s),0) into spent from (
  select t.stake as s from public.coin_tickets t where t.market_id=mk.id and t.wallet_id=w
  union all select b.stake as s from public.coin_bets b where b.market_id=mk.id and b.wallet_id=w) x;
 if spent+stake>cfg.max_stake then
  raise exception 'Como mucho % coins por partida',cfg.max_stake;
 end if;
 if (select balance from public.coin_wallets where id=w)<stake then raise exception 'Saldo insuficiente'; end if;
 if jsonb_typeof(p_input->'legs') is distinct from 'array'
  or jsonb_array_length(p_input->'legs') not between 1 and 5 then raise exception 'Selecciones no válidas'; end if;

 insert into public.coin_tickets(market_id,wallet_id,stake,odds) values(mk.id,w,stake,1) returning id into tid;
 for leg in select value from jsonb_array_elements(p_input->'legs') loop
  -- El marcador exacto ya dice quién gana: combinarlos duplicaría la cuota.
  if leg->>'kind' in ('winner','score') and ('winner'=any(kinds) or 'score'=any(kinds)) then
   raise exception 'El marcador exacto ya incluye al ganador';
  end if;
  if leg->>'kind'='scorer' and ('scorer:'||(leg->>'player_id'))=any(kinds) then
   raise exception 'Ese jugador ya está en el boleto';
  end if;
  kinds:=array_append(kinds,case when leg->>'kind'='scorer'
   then 'scorer:'||(leg->>'player_id') else leg->>'kind' end);
  if leg->>'kind'='winner' then
   quote:=(mk.odds->>(leg->>'team'))::numeric;
   if quote is null then raise exception 'Cuota no disponible'; end if;
   insert into public.coin_ticket_legs(ticket_id,kind,team,odds) values(tid,'winner',leg->>'team',quote);
  elsif leg->>'kind'='score' then
   win_prob:=1/greatest(1.05,(mk.odds->>(leg->>'team'))::numeric)/1.08;
   quote:=public._coin_score_odds(p_league,s.id,(leg->>'win_goals')::int,(leg->>'lose_goals')::int,win_prob,(sig->>'target')::int);
   insert into public.coin_ticket_legs(ticket_id,kind,team,win_goals,lose_goals,odds)
    values(tid,'score',leg->>'team',(leg->>'win_goals')::int,(leg->>'lose_goals')::int,quote);
  elsif leg->>'kind'='scorer' then
   if not ((mk.signature->'red') ? (leg->>'player_id') or (mk.signature->'blue') ? (leg->>'player_id')) then
    raise exception 'Ese jugador no está en la partida';
   end if;
   quote:=public._coin_scorer_odds(p_league,s.id,(leg->>'player_id')::uuid,(leg->>'line')::int);
   insert into public.coin_ticket_legs(ticket_id,kind,player_id,line,odds)
    values(tid,'scorer',(leg->>'player_id')::uuid,(leg->>'line')::int,quote);
  else raise exception 'Tipo de apuesta desconocido'; end if;
  total:=total*quote;
 end loop;
 total:=least(50,round(total,2));
 -- La cuota que se vio al apostar tiene que ser la que se paga.
 if (p_input->>'expected_odds') is not null
  and abs((p_input->>'expected_odds')::numeric-total)>0.01 then
  raise exception 'La cuota ha cambiado. Actualiza la aplicación y revisa la apuesta';
 end if;
 update public.coin_tickets set odds=total where id=tid;
 perform public._coin_delta(w,-stake,'stake',mk.id);
end $$;
revoke all on function public.coins_command(uuid,text,jsonb) from public,anon;
grant execute on function public.coins_command(uuid,text,jsonb) to authenticated;

-- -------------------------------------------------------------- snapshot ---

-- La app necesita ver sus boletos, si ya giró hoy y si tiene el veto puesto.
alter function public.coins_snapshot(uuid,uuid) rename to _coins_snapshot_before_tickets;
revoke all on function public._coins_snapshot_before_tickets(uuid,uuid) from public,anon,authenticated;

create function public.coins_snapshot(p_league uuid,p_season uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare base jsonb; pid uuid; w uuid; begin
 base:=public._coins_snapshot_before_tickets(p_league,p_season);
 select id into pid from public.players where league_id=p_league and account_id=auth.uid() and active;
 if pid is null then return base||jsonb_build_object('tickets','[]'::jsonb,'spun_today',false,'excluded',false); end if;
 select id into w from public.coin_wallets where season_id=p_season and player_id=pid;
 -- Un administrador necesita ver a quién le toca levantar el veto.
 base:=base||jsonb_build_object('excluded_players',
  case when public.member_role(p_league)='admin' then coalesce((select jsonb_agg(player_id)
   from public.coin_exclusions where league_id=p_league),'[]'::jsonb) else '[]'::jsonb end);
 return base||jsonb_build_object(
  'excluded',exists(select 1 from public.coin_exclusions where league_id=p_league and player_id=pid),
  'spun_today',exists(select 1 from public.coin_spins
    where wallet_id=w and day=(now() at time zone 'Europe/Madrid')::date),
  'tickets',coalesce((select jsonb_agg(jsonb_build_object(
     'id',t.id,'market_id',t.market_id,'stake',t.stake,'odds',t.odds,'returned',t.returned,
     'created_at',t.created_at,
     'legs',(select jsonb_agg(jsonb_build_object(
        'kind',g.kind,'team',g.team,'player_id',g.player_id,'line',g.line,
        'win_goals',g.win_goals,'lose_goals',g.lose_goals,'odds',g.odds))
       from public.coin_ticket_legs g where g.ticket_id=t.id))
    order by t.created_at desc)
   from public.coin_tickets t where t.wallet_id=w),'[]'::jsonb));
end $$;
revoke all on function public.coins_snapshot(uuid,uuid) from public,anon;
grant execute on function public.coins_snapshot(uuid,uuid) to authenticated;

commit;

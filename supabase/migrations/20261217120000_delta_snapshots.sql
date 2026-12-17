-- Segunda ronda contra la cuota de tráfico (egress) del plan gratuito.
--
-- Medido en producción el 17/12 tras el snapshot ligero:
--   · league_snapshot_lite: 0,75 MB, de los que 0,73 MB son `matches` (todo el
--     historial). Se descarga ~440 veces al día (Realtime, foco, sondeo) aunque
--     las partidas solo cambian unas pocas veces.
--   · coins_snapshot: 0,17 MB, de los que 0,16 MB son las fotos incrustadas en
--     `standings[].avatar_url`, que la app ya tiene por league_avatars.
-- Juntos suponían ~450 MB al día laborable: el doble de la cuota mensual.
--
-- No se modifica ninguna función existente (las PWA con versiones anteriores en
-- caché siguen igual). La app nueva usa:
--   · league_snapshot_delta(p_league, p_matches_hash, p_since)  igual que
--     league_snapshot_lite más `matches_hash` (md5 del bloque `matches`) y
--     `matches_mode`:
--       same    la huella del cliente es la vigente: `matches` va a null.
--       append  solo hay partidas creadas después de p_since (la más reciente
--               que tiene el cliente) y las anteriores no han cambiado: se
--               envían solo las nuevas.
--       full    cambió alguna anterior o el cliente no tiene nada: todas.
--     Las huellas se calculan sobre el JSON exacto, así que cualquier cambio en
--     una partida (corrección, anulación, goleadores) obliga a enviarlas todas.
--   · coins_snapshot_lite(p_league, p_season)  igual que coins_snapshot sin
--     `standings[].avatar_url`.
-- Ambas delegan en las actuales y heredan sus permisos.
begin;

do $$ begin
 if (select md5(replace(prosrc,chr(13),'')) from pg_proc
     where oid='public.league_snapshot_lite(uuid)'::regprocedure)
    is distinct from 'cdab418b94dc47c479bdf29e4e1ef240' then
  raise exception 'league_snapshot_lite no coincide con la de la migración 20261214110000_slim_league_snapshot revisada.';
 end if;
 if (select md5(replace(prosrc,chr(13),'')) from pg_proc
     where oid='public.coins_snapshot(uuid,uuid)'::regprocedure)
    is distinct from 'dbb32a3b5de68f0f71f9614c2f21d42b' then
  raise exception 'coins_snapshot no coincide con la de la migración 20261206120000_weekday_spins revisada.';
 end if;
end $$;

create or replace function public.league_snapshot_delta(
  p_league uuid, p_matches_hash text default null, p_since timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb:=public.league_snapshot_lite(p_league); m jsonb; h text; older text;
begin
 m:=coalesce(s->'matches','[]'::jsonb);
 h:=md5(m::text);
 -- 1. Nada ha cambiado: no se reenvían.
 if p_matches_hash is not distinct from h then
  return s||jsonb_build_object('matches_hash',h,'matches_mode','same','matches','null'::jsonb);
 end if;
 -- 2. Solo hay partidas nuevas: las anteriores a p_since (en el mismo orden)
 --    dan exactamente la huella que tiene el cliente. Se envían solo las nuevas.
 if p_since is not null and p_matches_hash is not null then
  select md5(coalesce(jsonb_agg(e order by o),'[]'::jsonb)::text) into older
  from jsonb_array_elements(m) with ordinality as x(e,o)
  where (e->>'created_at')::timestamptz<=p_since;
  if older=p_matches_hash then
   return s||jsonb_build_object('matches_hash',h,'matches_mode','append',
     'matches',coalesce((select jsonb_agg(e order by o) from jsonb_array_elements(m) with ordinality as x(e,o)
       where (e->>'created_at')::timestamptz>p_since),'[]'::jsonb));
  end if;
 end if;
 -- 3. Cambió alguna anterior (corrección, anulación, goleadores) o el cliente no
 --    tiene nada: historial completo.
 return s||jsonb_build_object('matches_hash',h,'matches_mode','full');
end $$;

create or replace function public.coins_snapshot_lite(p_league uuid, p_season uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb:=public.coins_snapshot(p_league,p_season);
begin
 if coalesce(jsonb_typeof(s->'standings'),'')<>'array' then return s; end if;
 return s||jsonb_build_object('standings',coalesce((select jsonb_agg(e-'avatar_url' order by o)
   from jsonb_array_elements(s->'standings') with ordinality as x(e,o)),'[]'::jsonb));
end $$;

revoke all on function public.league_snapshot_delta(uuid,text,timestamptz),public.coins_snapshot_lite(uuid,uuid) from public,anon;
grant execute on function public.league_snapshot_delta(uuid,text,timestamptz),public.coins_snapshot_lite(uuid,uuid) to authenticated;

commit;

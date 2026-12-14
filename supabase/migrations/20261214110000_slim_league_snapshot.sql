-- Snapshot ligero para reducir el tráfico de salida (egress) de Supabase.
--
-- league_snapshot devolvía ~2,2 MB por llamada (admin) y ~1,6 MB (jugador),
-- y cada móvil lo pide al abrir, al volver a la app, con cada evento de
-- Realtime y en el sondeo periódico. Lo que más pesaba no cambia casi nunca:
--   · players[].avatar_url  fotos incrustadas como data URL (~370 KB)
--   · seasons[].final_results  copia congelada de temporadas cerradas (~650 KB)
--   · audit  últimas 200 operaciones, solo para administradores (~560 KB)
--
-- No se modifica league_snapshot: las PWA que aún tengan la versión anterior
-- en caché siguen funcionando igual. La app nueva usa:
--   · league_snapshot_lite(p_league)  mismo contrato, pero cada jugador lleva
--     avatar_key (huella md5 de la foto) en vez de avatar_url; audit vacío; y
--     final_results solo si eres administrador (lo usa el palmarés de coins).
--   · league_avatars(p_league)  fotos por jugador; la app las pide solo cuando
--     cambia alguna huella.
--   · league_audit(p_league)  auditoría; solo al abrir Administración.
-- Las tres delegan en league_snapshot, así que heredan sus permisos (RLS,
-- pertenencia a la liga y rol) sin duplicar lógica. No cambia ningún dato.
begin;

-- Las funciones nuevas dependen de la forma exacta de league_snapshot.
do $$ begin
 if (select md5(replace(prosrc,chr(13),'')) from pg_proc
     where oid='public.league_snapshot(uuid)'::regprocedure)
    is distinct from '382779d1663b72eae0e5abfff94e9dc3' then
  raise exception 'league_snapshot no coincide con la de la migración 20261203165635_modular_wardrobe revisada. Revisa los cambios antes de aplicar esta migración.';
 end if;
end $$;

create or replace function public.league_snapshot_lite(p_league uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb:=public.league_snapshot(p_league); admin boolean;
begin
 admin:=s->>'role'='admin';
 return s||jsonb_build_object(
  'players',coalesce((select jsonb_agg(
     (p-'avatar_url')||jsonb_build_object('avatar_url',null,
       'avatar_key',case when coalesce(p->>'avatar_url','')<>'' then md5(p->>'avatar_url') end)
     order by o) from jsonb_array_elements(s->'players') with ordinality as x(p,o)),'[]'::jsonb),
  'seasons',case when admin then s->'seasons' else coalesce((select jsonb_agg(
     e||jsonb_build_object('final_results',null) order by o)
     from jsonb_array_elements(s->'seasons') with ordinality as x(e,o)),'[]'::jsonb) end,
  'audit','[]'::jsonb);
end $$;

create or replace function public.league_avatars(p_league uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(p->>'id',p->>'avatar_url'),'{}'::jsonb)
 from jsonb_array_elements(public.league_snapshot(p_league)->'players') p
 where coalesce(p->>'avatar_url','')<>'';
$$;

create or replace function public.league_audit(p_league uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(public.league_snapshot(p_league)->'audit','[]'::jsonb);
$$;

revoke all on function public.league_snapshot_lite(uuid),public.league_avatars(uuid),public.league_audit(uuid) from public,anon;
grant execute on function public.league_snapshot_lite(uuid),public.league_avatars(uuid),public.league_audit(uuid) to authenticated;

commit;

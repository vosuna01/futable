-- La ruleta diaria es de oficina: solo gira de lunes a viernes, en hora de
-- Madrid. El fin de semana no hay partidas, así que tampoco hay regalo.
--
-- Envuelve `coins_command` y `coins_snapshot` sin tocar lo anterior: el resto
-- de acciones y del resumen siguen pasando por las funciones ya aplicadas.
begin;

-- Una sola regla, compartida por el guarda y por lo que ve la interfaz.
create function public._coin_spin_open(p_when timestamptz default now())
 returns boolean language sql immutable set search_path='' as $$
 select extract(isodow from (p_when at time zone 'Europe/Madrid')::date) <= 5;
$$;
revoke all on function public._coin_spin_open(timestamptz) from public,anon,authenticated;

alter function public.coins_command(uuid,text,jsonb) rename to _coins_command_before_weekday;
revoke all on function public._coins_command_before_weekday(uuid,text,jsonb) from public,anon,authenticated;

create function public.coins_command(p_league uuid,p_action text,p_input jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
 if public.member_role(p_league) is null then raise exception 'Sin acceso' using errcode='42501'; end if;
 if p_action='spin' and not public._coin_spin_open() then
  raise exception 'La ruleta solo gira de lunes a viernes';
 end if;
 perform public._coins_command_before_weekday(p_league,p_action,p_input);
end $$;
revoke all on function public.coins_command(uuid,text,jsonb) from public,anon;
grant execute on function public.coins_command(uuid,text,jsonb) to authenticated;

alter function public.coins_snapshot(uuid,uuid) rename to _coins_snapshot_before_weekday;
revoke all on function public._coins_snapshot_before_weekday(uuid,uuid) from public,anon,authenticated;

create function public.coins_snapshot(p_league uuid,p_season uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select public._coins_snapshot_before_weekday(p_league,p_season)
  || jsonb_build_object('spin_open',public._coin_spin_open());
$$;
revoke all on function public.coins_snapshot(uuid,uuid) from public,anon;
grant execute on function public.coins_snapshot(uuid,uuid) to authenticated;

commit;

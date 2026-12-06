-- Que apostar nunca estorbe a apuntar un gol.
--
-- Todas las escrituras de la liga se turnan sobre la misma fila de `leagues`:
-- goles, apuestas, ruleta, tienda y vestuario. Mientras solo escribían quienes
-- jugaban no se notaba; con media oficina apostando desde la grada, un gol
-- puede quedarse esperando detrás de la cola y agotar el tiempo de la
-- petición, que es justo lo que no puede fallar.
--
-- Las coins pasan a esperar como mucho dos segundos por su turno: si la cola
-- está ocupada, la apuesta se rechaza al momento con un aviso claro y suelta
-- la conexión, en vez de quedarse bloqueando. El directo sigue esperando lo
-- que haga falta: mandan los goles.
begin;

-- El resumen de coins lista las apuestas propias en cada carga; sin este
-- índice se recorre la tabla entera, y se carga muchas veces por minuto.
create index if not exists coin_bets_wallet
 on public.coin_bets(wallet_id,created_at desc);

alter function public.coins_command(uuid,text,jsonb) rename to _coins_command_before_queue;
revoke all on function public._coins_command_before_queue(uuid,text,jsonb) from public,anon,authenticated;

create function public.coins_command(p_league uuid,p_action text,p_input jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
 set local lock_timeout='2s';
 perform public._coins_command_before_queue(p_league,p_action,p_input);
exception when lock_not_available then
 raise exception 'La partida está ocupándose de los goles. Inténtalo de nuevo en un momento';
end $$;
revoke all on function public.coins_command(uuid,text,jsonb) from public,anon;
grant execute on function public.coins_command(uuid,text,jsonb) to authenticated;

commit;

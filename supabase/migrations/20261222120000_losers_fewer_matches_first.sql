-- Directo: orden entre los dos que pierden. Va antes quien ha jugado menos
-- partidas hoy; si empatan, quien esperó más antes de entrar; si no, sorteo.
-- Hasta ahora la espera mandaba sobre las partidas. Mismo criterio que
-- `loserOrder` en src/domain/live.ts.
-- Solo cambia esa condición de la RPC original del directo, que la migración
-- afterwork renombró a `_live_before_afterwork`. No toca tablas ni partidas.
begin;
do $$
declare fn regprocedure:='public._live_before_afterwork(uuid,text,jsonb)'::regprocedure;
 body text;
 old_rule text:='if dw>fw or (dw=fw and (dp<fp or (dp=fp and random()<0.5))) then';
 new_rule text:='if dp<fp or (dp=fp and (dw>fw or (dw=fw and random()<0.5))) then';
begin
 body:=pg_get_functiondef(fn);
 if (length(body)-length(replace(body,old_rule,'')))/length(old_rule)<>1 then
  raise exception 'El desempate de los perdedores no es el revisado. Revisa los cambios antes de aplicar.';
 end if;
 body:=replace(body,old_rule,new_rule);
 body:=replace(body,'-- Both losers leave together. Longer wait before entering goes first; with the',
                    '-- Both losers leave together. Fewer matches played today goes first; with the');
 body:=replace(body,'-- same wait, whoever has played fewer matches today; only then a coin.',
                    '-- same number, the longer wait before entering; only then a coin.');
 execute body;
end $$;
commit;

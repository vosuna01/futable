# FutABLE · Tablet de pared

Vista de la [partida en directo](EN-DIRECTO.md) para una tablet colgada junto a la máquina. Botones grandes, pensados para tocar de lejos y con prisa.

> Vista interactiva solicitada por Pol y ampliada expresamente por Víctor el 10 de noviembre de 2026. Está dentro de la aplicación, en `?tablet`; no añade una ruta `/display`.

> **Estado (10 de noviembre de 2026):** migraciones 008 y 009 aplicadas y verificadas en producción. La app se publica desde `main` en GitHub Pages; Sites está retirado. La 009 añade la sustitución de jugadores y conserva los permisos del directo.

## Abrirla

- Enlace directo: [Modo tablet](https://vosuna01.github.io/futable/?tablet).
- Desde la app: Partida en directo → «Abrir modo tablet de pared».
- El icono de pantalla completa la pone a toda pantalla. Si el navegador lo permite, la pantalla no se apaga mientras está abierta (Wake Lock). Para que quede fija, añadidla a la pantalla de inicio como PWA y activad el modo de pantalla fija de la tablet (Android «Fijar aplicación», iPad «Acceso guiado»).
- Para probarla sin backend: abrid `/?tablet` y pulsad «Explorar demostración».

## Qué hace

| Toque                                                               | Acción RPC                   | ¿Necesita la 008?                                                                        |
| ------------------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------- |
| Marcador y jugadores en pista, cola por parejas                     | lectura                      | No                                                                                       |
| «Gol Madrid / Gol Barça» y «−» del equipo                           | `goal {team, delta}`         | No                                                                                       |
| Tocar a un jugador = gol suyo; «−» a su lado = quitar su último gol | `goal {team, delta, player}` | Sí. Sin la 008 el gol cuenta para el equipo y el goleador se pierde; la tablet lo avisa. |
| «Intercambiar defensa y delantero»                                  | `assign`                     | No                                                                                       |
| ⇄ en una pareja de la cola                                          | `prefer {player, post}`      | Sí. Sin la 008 da el error «necesita la migración 008».                                  |
| «Gana …» (con confirmación), «Deshacer último resultado»            | `result`, `undo`             | No                                                                                       |
| «A N goles» en la barra superior: elegir a cuántos goles se juega   | `target {goals}`             | Sí, la **010**. Vale para el resto de la sesión; sin elegir, manda la temporada.         |
| «Empezar partida» (propone la alineación acordada) y «Apuntar»      | `start`, `join`              | No                                                                                       |

«Quitar gol» sin jugador (botón del equipo, firmware y clientes antiguos) quita **el último gol de ese equipo**, sea de quien sea.

### Cambiar los integrantes de una pareja

Pulsa **Jugadores** en la cabecera de Madrid o Barça y elige defensa y delantero. Puedes mantener a uno, sustituir a ambos o elegir a alguien que aún no esté fichado. No se puede seleccionar a un rival, repetir jugador ni elegir a alguien inactivo.

Al guardar una sustitución, los salientes vuelven a la cola con la prioridad habitual y los entrantes dejan de esperar. El otro equipo permanece igual. **El marcador actual y sus goleadores vuelven a cero**, como avisa el diálogo; no se registra un resultado ni se altera ninguna partida guardada. El intercambio simple de posiciones sigue conservando los goles.

Si la sesión cambia en otro dispositivo mientras eliges, hay que volver a abrir el diálogo. La RPC comprueba también esa revisión, conserva su bloqueo e idempotencia y registra `live.replace` en la auditoría. Se cancela el deshacer del resultado anterior para evitar restaurar una alineación anterior al cambio.

Necesita aplicar una sola vez `supabase/migrations/009_live_replace_pair.sql` después de la 008. Añade un ayudante privado y la acción `replace` a la RPC existente; conserva los permisos de administrador, tablet y jugadores fichados. No modifica tablas ni datos de partidas. El helper no es invocable por clientes.

Comprobación de instalación:

```sql
select to_regprocedure('public.live_replace_pair_state(jsonb,text,text,text)');
```

### Celebración de gol y fin de partida

- **Cada gol** que entra en `goal_log`, venga de la tablet, del móvil o de los pulsadores del marcador, muestra 2,5 s una celebración con la foto de perfil de quien ha marcado (o sus iniciales; si el gol no tiene goleador, el escudo del equipo). No bloquea los toques.
- **Celebraciones**: el mismo goleador seguido suma «¡DOBLETE!» x2, «¡HAT-TRICK!» x3 e «¡IMPARABLE!» desde el cuarto, con más confeti, lluvia de emojis y temblor; cuantos más goles lleva el equipo en la partida, más grande la fiesta. En el fin de partida, los perdedores salen en gris, llorando y con una pulla; si no han marcado, sello de **¡ZAPATERO!**.
- **Confirmar con los pulsadores**: con la pantalla de fin abierta, el botón de gol de cualquier jugador del equipo ganador confirma la victoria (el marcador ESP32 espera 2 s tras el gol ganador para no confirmarla con un doble toque); el del perdedor no hace nada.
- **Serie al mejor de N**: se elige al empezar (ver EN-DIRECTO.md); la barra muestra «Serie · Madrid 1–0 Barça» y el fin de partida dice qué partida de la serie es o «FIN DE LA SERIE».
- **Sonidos**: cada gol suena con una fanfarria corta sobre un rugido de grada, y al llegar a los goles para ganar suenan tres pitidos y un acorde de victoria (el gol ganador solo suena con el de fin). Se generan en el navegador con Web Audio, sin archivos. Los navegadores solo permiten sonido después de un toque: **tocad la pantalla una vez** al colgar la tablet. El botón del altavoz de la barra superior los silencia; la elección se guarda en esa tablet.
- **Fin de partida:** cuando un equipo llega a los goles para ganar y va por delante, la tablet muestra a pantalla completa a los ganadores, el resultado y dos botones. **Confirmar** guarda la partida (`result`) y entra la siguiente. **Volver atrás** quita el último gol del registro (`goal` con `delta: -1` y su goleador), por si se pulsó dos veces o no valía, y se sigue jugando. El marcador físico deja de sumar al llegar al objetivo y espera esta confirmación.
- «Gana …» sigue disponible para terminar antes de llegar al objetivo.

### A cuántos goles se juega

El botón **A N goles** de la barra superior abre un selector de 1 a 10. Lo elegido se guarda en `state.target` y vale para la partida actual y las siguientes de la sesión; al cerrar la sesión vuelve a mandar la regla de la temporada. Cuando un equipo llega a ese número y va por delante, su botón «Gana …» se resalta. El marcador ESP32 lee el mismo valor.

Necesita `supabase/migrations/010_live_tiebreak_target.sql`, que se aplica después de la 009. La migración comprueba que la RPC de producción es exactamente la de la 009 y, si no lo es, no cambia nada. Además ajusta el desempate de los perdedores (ver EN-DIRECTO.md). No modifica tablas ni partidas.

Comprobación de instalación:

```sql
select bool_or(prosrc like '%''target''%') from pg_proc where proname='live_session_command';
```

### Puestos al entrar desde la cola

Cada persona que espera puede tener un puesto acordado (`queue[].post`). Al entrar dos juntos:

1. Si el primero de la cola tiene puesto, se respeta.
2. Si no, se respeta el del segundo.
3. Si ninguno lo tiene, el primero defiende y el segundo ataca, como hasta ahora.

La tablet lee la cola de dos en dos («Entran», «2ª», …). Con un número impar, el último espera a un perdedor de la partida siguiente para completar la pareja. Los perdedores vuelven a la cola sin puesto. El ⇄ de una pareja fija el puesto del primero, así que basta un toque. «Deshacer» devuelve la cola tal como estaba antes del resultado, puestos incluidos.

## Permisos: cuenta propia para la tablet

La tablet no está fichada. Hasta ahora `goal/result/assign/start/undo` exigían estar fichado o ser admin. La 008 añade el rol de liga **`scoreboard`**:

- Lee la liga como cualquier miembro.
- Lleva la pista: `start`, `goal`, `assign`, `result`, `undo`, `prefer`, y quita gente de la cola.
- **No** es admin: no puede gestionar jugadores, temporadas, accesos ni leer la auditoría, ni corregir o anular partidas desde Administración.
- Puede apuntar partidas sueltas con `save_match`, igual que cualquier jugador autorizado.
- Solo cierra la sesión del día si la abrió ella.

**Riesgo.** La sesión queda abierta en un dispositivo en un espacio común. Quien la coja puede tocar el marcador, guardar resultados falsos en el directo o apuntar partidas sueltas, como haría un jugador. No puede tocar la administración. Si se pierde la tablet o se sospecha de un mal uso, un admin revoca el acceso (Administración → Gestionar acceso → desmarcar «Acceso activo») y se corrigen las partidas desde el historial. No uséis una cuenta admin en la tablet: daría el control total de la liga.

## Despliegue (quien tenga acceso a Supabase)

El código de la vista funciona sin la 008 (goles por equipo, intercambio, resultado, deshacer) **siempre que la cuenta sea admin o esté fichada**. La cuenta propia de la tablet, los goleadores y los puestos de la cola necesitan la 008.

1. Comprobad que la 006 y la 007 ya están aplicadas: `select proname from pg_proc where proname='live_session_command';` y revisad el historial de migraciones. La 008 sustituye `live_session_command` y `check_live`.
2. Haced una copia de seguridad.
3. Probadla primero en un proyecto de desarrollo: `pnpm test` ejecuta `tests/live-tablet-database.test.ts` y vuelve a pasar toda la batería del directo con la 008 encima.
4. Aplicad `supabase/migrations/008_live_tablet.sql` en el SQL Editor de producción. Es una sola transacción: si algo falla, no cambia nada.
5. Cread la cuenta de la tablet registrándola desde la app con un correo del equipo (no personal). Un admin copia su UUID y, en Administración → Gestionar acceso, le da el permiso «Tablet de la pared».
6. En la tablet, iniciad sesión con esa cuenta y abrid `/?tablet`. No guardéis la contraseña en ningún documento ni chat.

Comprobación rápida tras aplicar: con la tablet, empezad una partida, marcad un gol tocando a un jugador y guardad el resultado. Después:

```sql
select * from public.match_scorers order by match_id desc limit 5;
```

**Vuelta atrás.** Revertir el código no deshace la migración. Para volver al comportamiento de la 007, aplicad de nuevo el cuerpo de `007_live_queue_guards.sql` y la `check_live` de la 006. Las sesiones con `goal_log` siguen siendo válidas, porque la 007 ignora esa clave. Antes de restaurar la restricción `role in ('admin','player')`, quitad el rol `scoreboard`. La tabla `match_scorers` puede quedarse.

## Estado del marcador físico en la barra

La barra superior muestra un chip con el estado de la placa ESP32 (`ScoreboardChip`, `useScoreboardStatus`, `src/domain/scoreboard-status.ts`):

- **Marcador conectado** (verde) o **WiFi débil** (ámbar, por debajo de −75 dBm): llegó un latido hace menos de 15 s.
- **Sin señal desde hh:mm** (rojo): tres latidos perdidos.
- **Buscando marcador…** / **no detectado**: ningún latido en los primeros 20 s tras abrir la tablet (la tablet funciona igual sin placa).

Al tocarlo: hora del último aviso, señal WiFi, tiempo encendida, goles pendientes de enviar, versión del firmware y último error.

La placa envía cada 5 s un `POST /realtime/v1/api/broadcast` al tema público `scoreboard:<league_id>`, evento `heartbeat`. **No escribe en la base de datos ni necesita migración**; tampoco toca `live_session_command`. El canal es público: cualquiera con la clave publicable y el UUID de la liga podría falsear el chip, pero nunca tocar datos. Si hiciera falta, se puede pasar a canal privado con una política en `realtime.messages`. En la demostración no aparece.

## Compatibilidad con el marcador físico (ESP32)

`goal {team, delta}`, `result {winner}` y `start {lineup}` aceptan exactamente lo mismo que antes, con `team` blue = Barça y red = Madrid. El firmware no cambia. Sus goles quedan sin goleador y la tablet puede atribuir los suyos en la misma partida.

## Pruebas

- `tests/live-tablet.test.ts`: goleadores, quitar goles, sesiones anteriores a la 008, alineación de la cola y rotación.
- `tests/live-tablet-database.test.ts`: rol `scoreboard`, permisos, `goal` con jugador, `prefer`, `match_scorers`, deshacer y compatibilidad con sesiones antiguas, en PostgreSQL embebido.
- `tests/live-database.test.ts`: la batería original del directo, ahora con la 008 aplicada.
- `tests/e2e/tablet.spec.ts`: partida completa en la tablet, en móvil y escritorio, sobre la demostración.

## Pendiente (fuera de este cambio)

- Mostrar los goleadores de cada partida en el historial. Desde la migración `014_snapshot_scorers.sql`, `league_snapshot` devuelve `scorers` en cada partida, y la clasificación y los perfiles ya suman los goles de cada jugador. Solo cuentan los goles con goleador de partidas en directo: los goles por equipo y las partidas apuntadas a mano no tienen goleador.
- Si una partida del directo se corrige luego desde Administración cambiando jugadores, sus goleadores no se ajustan solos.

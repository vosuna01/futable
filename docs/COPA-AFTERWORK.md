# Copa Afterwork: la mesa, la final y el trofeo del día

La Liga Mediodía mantiene su MMR. Cada Copa es un evento de un día, con su propio historial, bolsillo de coins y pareja campeona. No es un cuadro de eliminatorias automático: el organizador decide cuándo se juega la final y qué dos parejas la disputan.

## Para jugar

1. En Inicio o Directo, el administrador pulsa **Crear Copa Afterwork**, pone nombre y elige goles por partida.
2. **Jugar esta Copa en la mesa** abre una confirmación. Solo se puede cambiar desde Liga con el marcador a 0–0 y sin serie pendiente. La sesión anterior se cierra, los resultados quedan intactos y los jugadores fichados pasan a la cola de Copa. Se preparan las parejas de nuevo.
3. Se juega al rey de la pista. Los goles del móvil, tablet y marcador físico usan la misma sesión. El encabezado indica siempre la competición de la mesa; el selector sirve para consultar clasificaciones e historial, no para trasladar una partida.
4. Antes de irse, el organizador prepara las dos parejas finalistas. En tablet se pueden sustituir jugadores; con 0–0 pulsa **Preparar la final del día**. Se puede elegir una partida o tenis al mejor de 3, 5 o 7. La opción de final al iniciar una mesa vacía también sigue disponible.
5. Se confirma el resultado en el marcador, o con el pulsador ganador según el firmware. En tenis se confirma cada parcial: el trofeo llega solo al ganar la serie completa.
6. Ambos campeones reciben automáticamente **Campeones de Copa** en el palmarés y su vitrina, identificados por nombre de Copa y fecha. Antes del cierre se puede deshacer el resultado, lo que retira el trofeo provisional; la final corregida vuelve a publicarlo.
7. **Terminar Copa y volver a Liga** congela el evento y conserva el trofeo. Una Copa con partidas válidas ya no se puede cancelar ni cerrar sin final. Una Copa vacía sí puede cancelarse. No se crea otra mientras quede una abierta.

## ESP32 y pulsadores

El protocolo documentado sigue siendo `live_session_command`: `goal {team, delta, player?}`, `result {winner}`, `start {lineup}`. Los IDs internos se mantienen: red = Madrid, blue = Barça. Cada petición necesita `season_id`, `session_id`, `revision` y un `operation_id` UUID; un reintento conserva el payload completo y el mismo UUID.

La versión anterior rechazaba goles si un marcador conservaba el ID de Liga al pasar la mesa a Copa. Ahora el servidor resuelve la competición a partir del `session_id` para cuentas con rol `scoreboard`. Comprueba la pertenencia a la liga y mantiene los controles de revisión, sesión e idempotencia. Una petición a otra sesión o una revisión antigua sigue rechazándose. No se amplían los permisos de jugadores.

El firmware debe consultar la sesión activa de la mesa por `league_id` y `status=active`, no elegir arbitrariamente la primera temporada activa (Liga y Copa pueden estar abiertas simultáneamente). Debe usar `session.season_id` y `state.target`; en tenis, `state.series` y `state.cup_final` permanecen en la misma sesión. Tras confirmar un parcial se vuelve a leer la sesión.

El firmware del marcador (TTGO LoRa32 + 4 pulsadores) está en [`firmware/futable-ttgo/`](../firmware/futable-ttgo/README.md). Cumple lo anterior: lee la sesión activa por `league_id` y `status=active`, usa `session.season_id` y `state.target`, muestra `state.series`, confirma con el pulsador de un ganador (2 s después del gol ganador) y vuelve a leer la sesión tras cada comando. Las credenciales van en `secrets.h`, que no se sube (hay un `secrets.example.h`). Queda pendiente la prueba física con la Copa en la mesa.

## Validación

La migración `afterwork_table_and_trophies` conserva el motor original como auxiliar privado y añade la activación de mesa, la final en una mesa ocupada y los premios idempotentes. No cambia resultados históricos ni asigna un campeón a las Copas antiguas canceladas.

`tests/afterwork-database.test.ts` recorre cambio de mesa, gol con ID de Liga retenido, revisión antigua, final de tenis, publicación, deshacer, cierre y permisos. `tests/e2e/new-season.spec.ts` recorre creación, activación, marcador tablet, goles, final y vista de campeones en móvil y escritorio. Las pruebas de interfaz interceptan el servidor; no registran resultados reales.

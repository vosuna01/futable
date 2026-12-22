# futable-ttgo — Marcador de futbolín con TTGO LoRa32 + 4 botones

Marcador físico para el modo **Partida en directo** de FutABLE. La app y la tablet de pared llevan la cola, **empiezan y confirman** las partidas; la placa muestra quién juega y apunta los goles de cada jugador con 4 botones en la mesa.

## 1. Botones de jugador

Un pulsador por jugador, al lado de su sitio en la mesa. Cada botón tiene **dos cables: uno al GPIO y otro a GND** (el pulsador no tiene polaridad: da igual cuál es cuál).

| Botón | GPIO (T3 V1.3) |
|---|---|
| 1 · Barça **defensa** | **17** |
| 2 · Barça **delantero** | **4** |
| 3 · Madrid **defensa** | **13** |
| 4 · Madrid **delantero** | **23** |
| Los 4 cables de vuelta | cualquier **GND** (pueden ir juntos) |

- No hace falta ninguna resistencia: los cuatro pines usan el pull-up interno.
- Con cables largos (más de ~1 m) o si aparecen goles fantasma, pon una resistencia de 10 kΩ de cada GPIO a 3V3 y usa cable trenzado; no los pases junto a cables de corriente.
- Si en tu placa no aparece rotulado alguno de estos pines, cámbialo en `BUTTON_PINS` de `config.h`. Evita 32 y 33 (en esta T3 V1.3 están tirados a GND: probado), 0, 2, 12 y 15 (arranque), 5, 14, 18, 19, 26, 27, 34 y 35 (radio LoRa) y 21/22 (pantalla).
- El teclado 4x4 ya no se usa: puedes desconectarlo.

## 2. Instalar y compilar

1. Arduino IDE → Placa: **TTGO LoRa32-OLED** (core ESP32 de Espressif **3.x**; probado con 3.3.9). La verificación HTTPS usa el paquete de certificados raíz que trae el core.
2. Gestor de librerías → instala **U8g2** (olikraus) y **ArduinoJson** (Benoit Blanchon, v7).
3. Rellena `secrets.h` (copia de `secrets.example.h`): WiFi, URL y clave pública de Supabase (en `src/data/backend-settings.json` del repo de la web) y email/contraseña de la cuenta de la placa.
4. Revisa `BOARD_VARIANT` y `BUTTON_PINS` en `config.h` y sube.

`secrets.h` está en `.gitignore`: no se sube al repositorio.

### La cuenta de la placa: rol «Tablet de la pared»

La web solo deja sumar goles y guardar resultados del directo a quien está **fichado** en la sesión, a un **administrador** o, desde la migración 008, a una cuenta con rol **`scoreboard`** («Tablet de la pared»). La placa no se ficha (no juega), así que usa una cuenta con ese rol: puede ser la misma de la tablet de pared o una propia. No uses una cuenta personal (con rol de jugador la placa ve la partida pero la web rechaza sus goles: «Fíchate para llevar la partida en directo») ni una admin. Desactiva su ficha de jugador para que no salga en el ranking. Al arrancar, el monitor serie muestra el rol (`rol de la cuenta: scoreboard`).

### Diagnóstico por el monitor serie (115200)

- `[wifi] Conectado en N s · señal −XX dBm · canal C`: por debajo de −75 dBm la señal es débil.
- `[wifi] Desconectado, motivo …`: 15/204 contraseña, 201 no encuentra la red (el ESP32 solo ve redes de 2,4 GHz).
- A los 15 s sin WiFi busca la red una vez y dice si la ve y con qué señal.
- `[net] Partida: abierta, en juego 2-1, cola 3…` cada vez que cambia lo que ve; si no puede leerla, el código HTTP y el motivo.
- `[net] La web dice: …` cuando la web rechaza una pulsación (p. ej. permisos).

## 3. Cómo se usa

1. Los jugadores se fichan en la app y la partida se **empieza en la tablet** (o en la app). La placa muestra los 4 que juegan.
2. Durante la partida, cada uno pulsa **su** botón cuando marca:

| Botón | Acción |
|---|---|
| Pulsar | Gol de ese jugador (queda como goleador en la web) |
| Mantener 1 s | Quitar el último gol de ese jugador |

3. El botón va con el **puesto**, no con la persona: si en la tablet se intercambian defensa y delantero, el botón de defensa apunta el gol a quien sea defensa en ese momento.
4. Cuando un equipo llega a los **goles para ganar** (los de la sesión si se fijaron en la tablet; si no, los de la temporada; arriba se ve `a 3`), la placa muestra **FIN DE PARTIDA** y deja de sumar. Si fue un error, mantener el botón quita ese gol.
5. Se confirma pulsando el **botón de cualquier jugador del equipo ganador** (pasados 2 s desde el gol ganador, para que un doble toque no la confirme) o en la tablet. El botón del perdedor no confirma. Al guardar, la web rota la cola y la placa muestra a los siguientes.
6. En una **serie al mejor de N** (se elige en la tablet al empezar), la placa muestra arriba el marcador de la serie, por ejemplo `a 3 · 1-0 de 3`.

- En pantalla: `D` (defensa) y `A` (ataque/delantero) de cada equipo y, a la derecha de cada nombre, sus goles en la partida.
- El marcador es el mismo que el de la tablet y la app: lo que se suma en un sitio aparece en el otro en ~2 s.
- En un microcorte de WiFi, el gol se guarda y se envía al reconectar, hasta 20 s después de pulsar (`CMD_MAX_AGE_MS`). Sin internet durante más tiempo la placa no apunta nada y lo avisa en pantalla.

## 4. Qué hace por dentro

Dos tareas en segundo plano (core 0), cada una con **su propia conexión HTTPS persistente**:

- **`cmd` (prioridad alta): solo goles y confirmaciones.** Cada botón se envía con la RPC `live_session_command`, acción `goal {team, delta, player}`, la misma que usa la tablet, con `operation_id` y `revision`. Cuando no hay nada que enviar, manda el latido por esa misma conexión, que así se mantiene abierta y el siguiente gol no paga el handshake TLS (~1–2 s en el ESP32).
- **`poll`: sesión y lectura.** Inicia sesión en Supabase, lee la liga, la temporada (y su `target`) y los nombres de los jugadores, y consulta `live_sessions` cada 2 s (incluye `target` de la sesión y `goal_log` con los goleadores) con un plazo de 3 s: si la red tropieza, reintenta enseguida en lugar de esperar 8 s.

Hasta la versión `2026-12-10` todo iba en una sola tarea en serie: una lectura atascada (8 s de timeout y reintentos) retrasaba los goles pulsados y se comía los latidos, y la tablet daba la placa por perdida aunque siguiera viva. Medido en producción el 17/12: la web contesta los goles en 0,26 s de media (p95 0,5 s); los retrasos estaban en la placa.

- El handshake TLS tiene un plazo de 5 s (desde `2026-12-21`; antes, los 120 s por defecto del core). El 21/12 en producción la placa antigua se quedó muda ~133 s tres veces y soltó luego varios goles de golpe: un microcorte de WiFi a mitad de handshake la dejaba colgada.
- Si se pierde la respuesta de un gol, se repite **exactamente la misma petición** (mismo `operation_id` y mismo contenido) mientras siga la misma partida y no pasen 20 s desde la pulsación; si la web ya lo había aplicado, no lo duplica. El plazo cuenta desde que se pulsó: una cola atascada caduca a la vez en vez de ir sumando esperas.
- Si otro dispositivo ha cambiado la sesión entre medias, la placa relee (por la conexión de goles, sin esperar a la otra tarea) y reintenta las veces que haga falta; si mientras tanto se guardó la partida, la pulsación se descarta para no sumarla a la siguiente.
- Las lecturas que llegan fuera de orden (una revisión más antigua que la ya mostrada) se descartan.
- La placa no envía `start`.
- El monitor serie (115200) muestra cada paso con el prefijo `[net]`; cada gol indica el tiempo de la petición y el total desde la pulsación.
- Cada 30 s, una línea `[mem]` con la memoria libre, el **mayor bloque libre** (lo que limita abrir una conexión TLS), el mínimo desde el arranque, la señal, los fallos y los cortes de WiFi. Si el mayor bloque baja con las horas, la memoria se está fragmentando.

- **Señal de vida:** cada `HEARTBEAT_MS` (4 s), con la sesión iniciada y sin goles en cola, envía un latido por Realtime Broadcast (`/realtime/v1/api/broadcast`, tema `scoreboard:<league_id>`) con `fw`, `rssi`, `uptime`, `pending`, `heap`, `err` y, desde `2026-12-17`, `lat` (ms desde la pulsación hasta la respuesta del último gol), `poll` (s desde la última lectura correcta), `fails` (peticiones sin respuesta) y `drops` (cortes de WiFi). La tablet lo muestra como «Marcador conectado», «va lento» (gol > 2 s o lectura > 10 s) o «WiFi débil», y al tocarlo enseña esas cifras. Desde `2026-12-22` incluye `block` y `minheap` (mayor bloque libre y mínimo de memoria). No se envía justo después de una pulsación; si coincide con un gol, este espera como mucho a que acabe el latido (1,5 s, algo más si hay que reabrir la conexión). `FW_VERSION` en `config.h` identifica la versión flasheada.
- **Liga y Copa a la vez:** la placa usa la temporada de la **sesión de la mesa** (`live_sessions.season_id`) para sus comandos y para los goles para ganar, y la relee si la mesa pasa de Liga a Copa (ver `docs/COPA-AFTERWORK.md`).
- **WiFi:** sin ahorro de energía y a potencia máxima (19,5 dBm). Si la tablet sigue marcando cortes o «WiFi débil» (por debajo de −75 dBm), acerca la placa al router o pon un repetidor de 2,4 GHz cerca de la mesa: es lo que más mejora la latencia.

Hay una versión anterior (registro manual con teclado 4x4 y números de jugador) que no está en este repositorio.

## 5. Validación (con la placa)

1. **Botones:** `BUTTON_TEST_ONLY 1` en `config.h` y sube. Cada pulsación sale en pantalla y en el monitor serie (`Botón 1 (Barça defensa, GPIO 32): pulsación`, o `MANTENIDO`). Si salta un botón sin tocarlo, pon la resistencia de 10 kΩ.
2. **Conexión:** vuelve a `0`. En el monitor serie: `Sesión iniciada`, `rol de la cuenta: scoreboard`, la temporada y los jugadores.
3. **Partida:** empieza en la tablet con 4 fichados. Comprueba los 4 nombres y que cada botón suma al jugador correcto en la placa **y en la tablet**.
4. **Fin:** al llegar a los goles para ganar, la placa muestra FIN DE PARTIDA y no suma más; confirma en la tablet y comprueba que la placa carga a los siguientes.
5. **Corrección:** mantén el botón de un jugador con goles (le quita uno) y el de uno sin goles (avisa "no tiene goles").

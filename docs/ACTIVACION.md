# FutABLE · Activación de la liga real

## 30 de diciembre de 2026 · Tienda semanal Noche de partido

Publicado en `main` con el commit `11c968e`. GitHub Pages terminó el flujo 67 correctamente; la URL pública respondió HTTP 200 y el JavaScript servido contiene `shirt-faro`, `shorts-banda`, `base-noche` y la selección «Noche de partido».

Migración `20261230084450_weekly_shop_noche_de_partido.sql` aplicada en `foogrwxbycncnifbwlpe`, registrada como versión `20261230091050`. Añade las tres filas inicialmente desactivadas: Camiseta Faro (85), Shorts de Banda (60) y Base Noche (115). Tras comprobar el cliente desplegado, se desactivó `2026-12-09-saque` y se activó `2026-12-30-noche`. Verificado en producción: las tres nuevas están habilitadas y las tres anteriores retiradas. Solo cambia `enabled`; no toca inventario, saldo, historial ni la RPC de compras. La colección anterior sigue apareciendo en Mi colección si alguien ya la compró.

Validación local antes de publicar: 335 pruebas, 122 flujos E2E, 16 de acceso, 4 de hosting/PWA, build de producción y build bajo `/futable/`. Los E2E de compra, guardado y recarga pasan en móvil y escritorio con personaje 3D y SVG.

## 22 de diciembre de 2026 · Orden entre los dos que pierden

Migración `20261222120000_losers_fewer_matches_first.sql` (**aplicada el 22/12/2026** en `foogrwxbycncnifbwlpe`, desde el SQL Editor con la sesión de Pol, con el archivo exacto del commit `8ae6197`). De los dos que pierden va antes en la cola quien ha jugado menos partidas en la sesión; si empatan, quien esperó más antes de entrar; si no, sorteo. Antes mandaba la espera.

Cambia solo esa condición en `_live_before_afterwork`. Huella antes: `aa0d00c7621b2525612f9a136e0cd784`; después: `08d6e3053897c2dbcd57b3ba27ca2e21`, ambas iguales a las de la cadena de migraciones en PGlite. La función interna sigue sin permisos para clientes, y la sesión abierta y las 727 partidas válidas no cambiaron. Vuelta atrás: intercambiar `old_rule` y `new_rule` en el mismo bloque.

## 17 de diciembre de 2026 · Partidas incrementales y coins sin fotos

Medición en producción tras el snapshot ligero: el tráfico seguía en ~450 MB por día laborable (~10 GB/mes, el doble de la cuota del plan gratuito). En la hora de comida hubo 255 llamadas a `league_snapshot_lite` (0,75 MB, de los que 0,73 MB son `matches`) y 516 a `coins_snapshot` (0,17 MB, de los que 0,16 MB son fotos en `standings[].avatar_url`).

Migración `20261217120000_delta_snapshots.sql` (**aplicada el 18/12/2026** en `foogrwxbycncnifbwlpe`, una sola vez, tras comprobar que no existían `league_snapshot_delta` ni `coins_snapshot_lite` y que las guardas coincidían en producción). No modifica ninguna función existente. Guardas: `league_snapshot_lite` `cdab418b94dc47c479bdf29e4e1ef240` y `coins_snapshot` `dbb32a3b5de68f0f71f9614c2f21d42b`, comprobadas contra producción y contra la cadena de migraciones en PGlite. Añade:

- `league_snapshot_delta(p_league, p_matches_hash, p_since)`: el ligero más `matches_hash` y `matches_mode` (`same` sin partidas, `append` solo las creadas después de `p_since` si las anteriores no cambiaron, `full` el historial entero si cambió alguna anterior).
- `coins_snapshot_lite(p_league, p_season)`: `coins_snapshot` sin las fotos de la clasificación, que la app completa con las de la liga.

Tamaños medidos con datos reales (jugador, transacción `read only`): snapshot sin cambios 747 KB → 14,7 KB; una partida nueva añade ~1,3 KB; coins 170 KB → 5,3 KB. Estimación: ~12 MB por día laborable.

Verificación tras aplicarla (18/12, transacción `read only` como jugador de la liga `e51ccd56-…`, temporada de liga activa): `league_snapshot_delta` sin huella → `full`, 785 KB; con la huella vigente → `same`, 16,7 KB. `coins_snapshot` 366 KB → `coins_snapshot_lite` 21 KB, sin ninguna imagen; lo que queda es el ledger, boletos y apuestas propios del jugador, por eso varía de una cuenta a otra.

Cliente: escalera delta → ligero → completo según lo que exista en el servidor (PGRST202), así que el código puede publicarse antes que la migración. Vuelta atrás: revertir el commit del cliente; las funciones nuevas pueden quedarse.

## 14 de diciembre de 2026 · Snapshot ligero (cuota de tráfico)

Supabase avisó de que el plan gratuito superaba su cuota con fin del periodo de gracia el 21 de diciembre. Medición en producción: `league_snapshot` devolvía 2,2 MB (admin) y 1,65 MB (jugador). Lo que más pesaba: `seasons[].final_results` (654 KB), fotos en `players[].avatar_url` (368 KB) y `audit` (562 KB, solo admins). La app lo pedía cada 30 s y `coins_snapshot` (327 KB) cada 10 s en Directo, Apuestas, Club, Admin y la tablet de pared. La base de datos ocupa 32 MB: no es un problema de espacio.

Migración `20261214110000_slim_league_snapshot.sql`: **no modifica** `league_snapshot` (las PWA con la versión anterior en caché siguen igual). Añade `league_snapshot_lite` (fotos sustituidas por `avatar_key` = md5; sin auditoría; `final_results` solo para admins), `league_avatars` y `league_audit`. Las tres delegan en `league_snapshot` y heredan sus permisos. Guarda de huella sobre `league_snapshot`: `382779d1663b72eae0e5abfff94e9dc3` (comprobada contra producción y contra la cadena de migraciones en PGlite).

Cliente: usa el snapshot ligero y vuelve al completo si el servidor aún no tiene la función (PGRST202), así que el código puede publicarse antes o después de la migración. Fotos cacheadas por huella; auditoría solo al abrir Administración; sondeo de liga a 2 min y de coins a 60 s (mirando) o 5 min (de fondo). Los goles siguen refrescando al instante por Realtime y por la revisión de la sesión en directo. Vuelta atrás: revertir el commit del cliente; las funciones nuevas pueden quedarse o borrarse sin efecto sobre los datos.

Publicado en `main` con el commit `8d81d0b` (cliente y migración en el repo). Migración aplicada en `foogrwxbycncnifbwlpe` una sola vez, registrada como versión `20261214122040` (`slim_league_snapshot`; el archivo del repo conserva `20261214110000`). Antes de aplicar: `league_snapshot_lite`, `league_avatars` y `league_audit` no existían y la huella de `league_snapshot` era `382779d1663b72eae0e5abfff94e9dc3`; después sigue igual (no se modificó). Las tres funciones nuevas: `authenticated` sí, `anon` no.

Verificación en producción, en transacción `read only` con un miembro de rol jugador de la liga `e51ccd56-6708-449a-8d2a-48eb4e4c0bd4`: `league_snapshot` 1,65 MB (1,578 MiB); `league_snapshot_lite` 0,63 MB (0,605 MiB), con las mismas claves de primer nivel; `league_avatars` 0,37 MB (0,351 MiB, 13 fotos para 13 de 21 jugadores con `avatar_key`), que solo se descarga cuando cambia una huella; `league_audit` vacío para un jugador.

## 7 de diciembre de 2026 · Copa del día y marcador

Aplicada `20261207102032_afterwork_table_and_trophies.sql` en `foogrwxbycncnifbwlpe`. Añade activación explícita de Copa en mesa, final con la mesa ocupada, compatibilidad del rol scoreboard con un ID de Liga retenido y trofeo automático al decidir la final. Los auxiliares anteriores y el publicador de trofeos quedan sin acceso para roles API.

Verificación en Supabase mediante una liga temporal dentro de una transacción revertida: creación, activación, cuatro jugadores, final al mejor de 3, goles con ID anterior, publicación tras el parcial decisivo, retirada al deshacer, nueva publicación y cierre. La prueba terminó con `qa_rolled_back=true`.

Antes y después: 522 partidas; huella de IDs/revisiones/estados `691688acde98006c709b3b63d2b0cc66`; huella de saldos `f3719592d0b885e129e916cf53aa055f`. No se asignó ningún premio retroactivo a la Copa cancelada. El firmware no está en el repositorio principal accesible: la prueba del ESP32 físico sigue pendiente de localizar su código.

Activada el 31 de octubre de 2026 con Supabase PostgreSQL, Auth y Realtime.

Actualización del 4 de diciembre de 2026: aplicada en producción la migración `20261203210000_bet_tickets.sql` (`ee7f35e`) desde el editor SQL con el rol `postgres`, comprobando antes que el SHA-256 del texto ejecutado coincidía con el del commit (`0264fa14…`). Crea `coin_tickets`, `coin_ticket_legs`, `coin_exclusions` y `coin_spins` con sus RLS, las funciones de cuotas y liquidación, y amplía `coins_command` y `coins_snapshot` renombrando las anteriores. No toca datos: las apuestas de `coin_bets` se siguen liquidando igual. Verificado después: las cuatro tablas y las nueve funciones existen. Vuelta atrás: restaurar el cuerpo de las funciones renombradas; las tablas nuevas quedan vacías mientras nadie apueste.

Actualización del 27 de noviembre de 2026: publicadas Liga Mediodía, Copa Afterwork, estreno de temporada, vestuario y celebraciones (`c8023e4`). Aplicadas en producción, después de la 017, las migraciones `20261127131231_competitions_mmr_reset.sql` y `20261127132615_character_shop.sql`. Activación administrativa explícita tras un ensayo revertido y la publicación en Pages: T1 cerrada con 416 partidas válidas congeladas y nueve premios publicados según sus reglas originales; T2 activa, todos en 1000 MMR y cero partidas nuevas. Se conservaron los 425 registros de la liga (incluidas anulaciones) y los saldos antiguos. Sin sesiones ni mercados pendientes al activar.

Los 12 personajes están en `character_assets` de Supabase y solo pueden leerlos miembros autenticados; no se publicaron imágenes personales en GitHub. La tienda contiene seis accesorios, con compras comprobadas en servidor e inventario persistente. Ver [reglas y operación de T2](TEMPORADA-2.md). Comprobados en producción los permisos de lectura, el catálogo y el MMR. Verificación local: 245 pruebas de dominio/PostgreSQL, 22 escenarios móvil/escritorio, 16 de autenticación y cuatro de hosting/PWA; compilación y publicación Pages correctas. El cierre no se repite: la RPC comprueba la activación previa y la huella de resultados.

Actualización del 5 de noviembre de 2026: migración 005 aplicada y sesión continua de rey de la pista activada. Cola compartida de parejas, victoria con un toque, marcador opcional real (goles nulos), rotación atómica y deshacer con anulación y restauración de cola. Sin revancha automática. Consulta [la guía de uso](REY-DE-LA-PISTA.md).

Verificación de esta actualización: TypeScript, 64 pruebas de dominio/PostgreSQL y 24 pruebas de navegador en móvil/escritorio. RPC online comprobada en transacción revertida: rotación, idempotencia, victoria sin marcador, deshacer, pausa sin rivales y cierre. Las 58 partidas existentes se conservaron y no quedaron sesiones ni datos de prueba nuevos.

Actualización del 26 de noviembre de 2026: migración `017_live_series.sql` aplicada en producción (sesión de Pol en el SQL Editor), con el archivo exacto del commit `af611ba`. Antes se comprobó en solo lectura que `live_session_command` tenía la huella de la 011 (`b643c21c…`), con una sesión en directo abierta y 393 partidas válidas; la propia migración lo vuelve a comprobar. Verificado después: la huella es la de la 017 (`b1a56298…`), incluye la serie al mejor de N, y la sesión abierta y las 393 partidas siguen igual. Sin `series` en `start` todo funciona como antes; no modifica tablas ni partidas. Vuelta atrás: reaplicar el cuerpo de la 011.

Actualización del 24 de noviembre de 2026: migración `016_mmr_odds.sql` aplicada en producción (sesión de Marc, rol Developer, desde el SQL Editor), con el archivo exacto del commit `8cddd0e` (SHA-256 `66b49eb6…`). Antes se comprobó en solo lectura que existía `_coin_odds`, que la 015 estaba aplicada, 352 partidas válidas y ningún mercado de coins abierto. Verificado después: `_mmr_ratings` da el mismo MMR que la app para los 11 jugadores, `_coin_odds` devuelve cuotas según el MMR, el modelo anterior queda como `_coin_odds_winrate` y los clientes no pueden ejecutar las funciones internas. Las apuestas anteriores conservan su cuota. Vuelta atrás y detalles en [MMR-CUOTAS.md](MMR-CUOTAS.md).

Actualización del 13 de noviembre de 2026: migración `014_snapshot_scorers.sql` aplicada en producción (sesión de Pol en el SQL Editor), con el archivo exacto del commit `87e5c2f`. Antes se comprobó en solo lectura que `league_snapshot` tenía la huella de la 001 (`3ba09a30…`) y que existía `match_scorers` (147 filas); la propia migración lo vuelve a comprobar. Verificado después: la huella de `league_snapshot` es la de la 014 (`3d0232d7…`) e incluye los goleadores. Solo añade la clave `scorers` a cada partida del snapshot; no modifica tablas ni partidas. Con ella la clasificación muestra los goles de cada jugador.

Actualización del 10 de noviembre de 2026: migración `011_live_close_any_member.sql` aplicada en producción (Pol, desde el SQL Editor), con el archivo exacto del commit `6552d3d`. Cualquier miembro activo de la liga puede cerrar la sesión en directo del día; antes solo quien la abrió o un administrador. Verificado después: la huella de `live_session_command` coincide con la de la 011 y conserva lo de la 010. No modifica tablas ni partidas.

Actualización del 10 de noviembre de 2026: migración `010_live_tiebreak_target.sql` aplicada en producción (Pol, desde el SQL Editor), con el archivo exacto del commit `63f3aa6`. Antes de aplicarla se comprobó que la 009 estaba aplicada y que la RPC coincidía con la del repositorio; la propia migración lo vuelve a comprobar. Verificado después: la huella de `live_session_command` coincide con la de la 010, existe la acción `target` y el desempate por partidas del día. No modifica tablas ni partidas; la sesión en directo abierta sigue siendo válida. En la app se retira el modo Rey de la pista (la base de datos conserva `king_sessions` y sus partidas).

Actualización del 9 de noviembre de 2026: migración `008_live_tablet.sql` aplicada en producción (Pol, desde el SQL Editor), con el modo tablet de pared. Consulta [la guía](TABLET-PARED.md).

- Antes de aplicarla, se comprobó en solo lectura que estaban aplicadas la 005, la 006 y la 007. Las funciones `live_session_command` y `check_live` de producción coincidían byte a byte con las del repositorio (006 y 007), así que la vuelta atrás es reaplicar esos archivos.
- Se aplicó el archivo exacto del commit `7e5d77f`, en una sola transacción, sin errores. No modifica datos existentes.
- Verificado después: tabla `match_scorers` con RLS y política de lectura, función `live_goal_log`, rol `scoreboard` admitido, `live_session_command` con `prefer` y goleadores, y `check_live` validando `goal_log`. Una sesión en directo abierta de antes de la migración sigue siendo válida; sus goles anteriores quedan sin goleador.
- Pruebas del cambio: 120 de dominio/PostgreSQL (incluida toda la batería del directo con la 008 aplicada) y 36 de navegador en móvil/escritorio.
- Pendiente: comprobar que la web publicada incluye `7e5d77f`, crear la cuenta de la tablet y darle el rol «Tablet de la pared» desde Administración.

- Proyecto: `foogrwxbycncnifbwlpe` (FutABLE, organización gratuita del propietario).
- Liga real: `e51ccd56-6708-449a-8d2a-48eb4e4c0bd4`.
- Temporada inicial: **Temporada 1**, activa, con goles variables (habitualmente 2 o 3).
- Equipos visibles: **Barça** y **Madrid**. Se conservan los identificadores internos para mantener el historial.
- Rey de la pista: al abrir una nueva partida se precargan los ganadores de la última partida válida de la temporada activa, en su mismo equipo y posición. Los puestos rivales quedan libres; pueden cambiarse todos los jugadores o empezar de cero. Las partidas anuladas y los jugadores inactivos no se arrastran.
- Migración 004 aplicada: cada cuenta puede editar su propia ficha (nombre y foto), sin cambiar su ID, rol ni partidas. Fotos JPEG optimizadas de hasta 48.000 caracteres, accesibles mediante los permisos existentes de la liga; no se usa un bucket público. La auditoría guarda si hay foto, nunca copias de la imagen.
- Perfiles verificados: 5 pruebas adicionales de permisos/identidad en PostgreSQL y pruebas de selección, conversión, guardado y retirada de foto en móvil/escritorio. RPC online comprobada en transacción revertida, sin editar cuentas reales.
- Migración 003 aplicada: el objetivo de temporada solo sugiere el marcador inicial. Se permiten marcadores enteros de 0 a 99, con ganador y sin empate. Cada victoria pesa igual en los rankings.
- Verificación adicional: 41 pruebas de dominio y PostgreSQL, 10 de navegador en móvil/escritorio y RPC online con 2–1, 3–1 y 7–1 dentro de una transacción revertida, sin dejar partidas de prueba.
- Mínimos iniciales: diez partidos; ajuste estadístico 10/20.
- El arranque de la liga real no incluye jugadores ni resultados ficticios. Cada persona crea su cuenta y su ficha se añade automáticamente como jugador.

## Acceso actual

Por autorización expresa del propietario, el registro con correo y contraseña entra directamente, sin verificar el correo mediante un mensaje. El SMTP de prueba de Supabase no permite enviar confirmaciones a todos los compañeros. No se ha añadido un servicio de pago ni un proveedor de correo adicional.

Los correos son identificadores declarados, no identidades verificadas. Los permisos se consultan en la membresía guardada en PostgreSQL, nunca en metadatos editables del usuario. Todas las altas personales reciben el rol `player`.

Los enlaces de acceso y la recuperación por correo no se ofrecen hasta configurar un servicio de correo. Si alguien pierde su acceso debe contactar con el administrador. Para activar esos flujos, configurar SMTP en Supabase y actualizar `emailDeliveryEnabled`; para exigir confirmación también hay que cambiar la configuración Auth y `emailConfirmationRequired`.

No se ha creado una contraseña personal para el propietario ni una cuenta administrativa compartida. El propietario debe crear su cuenta desde la web; después se podrá asignar administración a su UUID concreto desde Supabase. No se debe promover una cuenta basándose únicamente en un correo no verificado.

## Configuración del frontend

`src/data/backend-settings.json` contiene solo URL y **clave publicable**, diseñadas para enviarse al navegador. No contiene clave secreta, service role ni contraseña de base de datos. Las políticas RLS y las RPC comprobadas son la frontera de permisos. Las variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` permiten conectar otro proyecto; para ese proyecto, configurar también los indicadores de correo en `.env.local`.

La configuración pública se conserva en Sites y en el código para que una edición o nueva build no vuelva al modo sin backend. El contenido de la liga continúa requiriendo cuenta y membresía, aunque la web sea pública.

## Verificación remota ejecutada

Se usaron cuentas técnicas y una liga aislada, separadas de la liga real:

- Registro con contraseña y sesión real sin confirmación de correo.
- Autoalta idempotente con creación de ficha y rol de jugador; el intento de enviar `role: admin` en metadatos no concede privilegios.
- Bloqueo del acceso anónimo, de configuración privada y de la lectura entre ligas.
- Cuatro solicitudes concurrentes con el mismo UUID: una sola partida.
- Guardado de cuatro posiciones y consulta desde una segunda sesión.
- Evento INSERT por Realtime, corrección con revisión y recuperación de un cambio perdido mediante consulta.
- Anulación trazable y cierre de la temporada técnica.

La primera comprobación detectó la diferencia entre conectar el canal y tener lista la suscripción PostgreSQL. Se añadió una consulta de recuperación al evento `system` que confirma `postgres_changes`; la segunda ejecución completa pasó.

La liga de verificación permanece cerrada y aislada por RLS. Las tres cuentas técnicas quedaron bloqueadas y sus membresías inactivas; no tienen acceso a la liga real. No se borró auditoría ni se mezclaron sus resultados con la temporada de oficina.

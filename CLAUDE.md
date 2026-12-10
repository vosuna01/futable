# CLAUDE.md · FutABLE

PWA de la liga de futbolín 2c2 de la oficina (ABLE Human Motion). Equipos visibles Barça/Madrid; IDs internos `blue` = Barça, `red` = Madrid (no renombrar: historial y firmware dependen de ellos). Producción: https://vosuna01.github.io/futable/ · Supabase `foogrwxbycncnifbwlpe` · liga real `e51ccd56-…`.

## Cómo trabajar conmigo

- Háblame en español, corto y al grano.
- Soy ingeniero electrónico: no expliques lo básico; sí el porqué de las decisiones de arquitectura.
- Cambios grandes (varias capas, migraciones, refactors): plan breve y espera mi OK. Cambios pequeños: hazlos directamente.
- Tras cada cambio: `pnpm test` y `pnpm build`. Si toca UI, también los e2e relevantes (`pnpm exec playwright test tests/e2e/<x>.spec.ts`).
- Commits pequeños y descriptivos, en español, en imperativo de 3.ª persona como el historial («Añade…», «Corrige…», «Evita…»).

## Módulos (una línea + doc)

- **Liga / resultados**: registro 2c2 con posiciones fijas, corrección y anulación auditadas. `README.md`, `docs/SEGURIDAD.md`
- **Rankings**: WR y ajustado bayesiano (prior 10/20, mínimo 10), por puesto, completos, parejas. `README.md` § Criterios
- **MMR (beta)**: Elo por equipos, K 40→24, penalización por regularidad solo en el mostrado; flags `VITE_MMR_*`. `docs/MMR-CUOTAS.md`
- **Directo**: sesión diaria con cola de sueltos, rotación, series al mejor de N; todo vía `live_session_command`. `docs/EN-DIRECTO.md`
- **Tablet de pared** (`/?tablet`, rol `scoreboard`): goleadores, celebraciones, objetivo de goles. `docs/TABLET-PARED.md`
- **Coins**: puntos virtuales por temporada, premio por victoria. `docs/COINS-Y-PALMARES.md`
- **Apuestas**: cuotas fijas por MMR solo a 0–0, boletos combinados, ruleta diaria. `docs/COINS-Y-PALMARES.md`, migr. `bet_tickets`
- **Palmarés / vitrina**: premios publicados al cerrar temporada y trofeo de Copa. `docs/COINS-Y-PALMARES.md`
- **Competiciones**: T2 = Liga Mediodía + Copa Afterwork (evento de un día con final). `docs/TEMPORADA-2.md`, `docs/COPA-AFTERWORK.md`
- **Tienda / vestuario**: cosméticos (Three.js), compras idempotentes, catálogo semanal. `docs/TIENDA-SEMANAL.md`, `docs/VESTUARIO-MODULAR.md`
- **Estreno de temporada**: intro cinemática tras el cierre. `docs/TEMPORADA-2.md`
- **Novedades**: modal tras actualizar la PWA. Ver abajo.
- **Marcador ESP32**: `firmware/futable-ttgo/`. Ver abajo.
- Retirado: Rey de la pista (`king_sessions` sigue en BD). Fuera de alcance: `/display`, kiosco, NFC.

## Stack (versiones resueltas en `pnpm-lock.yaml`)

Node 24 en CI (README admite 22.12+) · pnpm 11.25.0 (`packageManager`) · React 19.3.1 · Vite 7.3.7 · TypeScript 5.9.3 (strict) · Tailwind 4.3.3 · @supabase/supabase-js 2.118.0 · three 0.182.0 (fijo) · Vitest 3.2.7 + PGlite 0.3 · Playwright 1.64.1. Backend: Supabase Postgres + Auth + Realtime. Sin servidor propio.

## Comandos

```sh
corepack enable && pnpm install --frozen-lockfile   # también activa .githooks (prepare)
pnpm dev               # Vite en 127.0.0.1:5173 (¡conecta a PRODUCCIÓN salvo .env.local!)
pnpm test              # Vitest: dominio + migraciones en PGlite
pnpm build             # tsc -b + vite build + scripts/precache.mjs (SW/manifest)
pnpm preview
pnpm test:e2e          # Playwright móvil+escritorio sobre la demo (tests/e2e)
pnpm test:auth         # registro/Google con Auth interceptado (tests/auth-e2e, puerto 5175)
pnpm test:hosting      # requiere build con SITE_BASE_PATH=/futable/ (tests/hosting-e2e)
pnpm notes             # comprueba Novedades contra origin/main
pnpm test:online       # integración remota con escrituras: SOLO liga aislada y TEST_* env
```

Chrome local sin descargar Chromium: `$env:PLAYWRIGHT_CHANNEL='chrome'`.
**Antes de push a main**: `pnpm notes` (lo hace el hook), `pnpm test`, `pnpm build`, `pnpm test:e2e`, `pnpm test:auth` (= lo que corre `checks.yml`). Si tocas rutas/PWA/assets, también build con `SITE_BASE_PATH=/futable/` + `pnpm test:hosting`.

## Mapa de carpetas: dónde va cada cambio

```text
src/domain/      Lógica pura y tipos (rankings, mmr, live, odds, coins…). Sin React ni Supabase. Test unitario en tests/<x>.test.ts.
src/data/        Cliente Supabase (supabase.ts, timeout 15 s), hooks useLeague/useLiveSession/useCoins: RPC, Realtime, polling.
src/components/  Pantallas y UI. Un .tsx por vista; lógica nueva → domain/.
src/demo/        Datos ficticios en memoria («Explorar demostración»). Base de todos los e2e.
src/App.tsx      Shell: auth, navegación por estado (no hay router), SW, ?tablet, modales.
src/*.css        Estilos por módulo (live.css, shop.css…) importados globalmente; tokens en brand.css.
public/          Iconos, fuentes, avatares glTF, sw.js, manifest, páginas legales.
supabase/        migrations/ (orden = nombre) y bootstrap.sql (manual, una vez).
scripts/         precache PWA, check-whats-new, iconos, cabeza 3D, verify-online/pwa.
tests/           *.test.ts (Vitest/PGlite), e2e/, auth-e2e/, hosting-e2e/ (Playwright).
firmware/        Sketch Arduino del marcador ESP32.
docs/            Una guía por módulo + ACTIVACION.md (bitácora de producción).
```

URLs/recursos: usar siempre `appUrl()` (`src/domain/app-url.ts`) por el prefijo `/futable/`.

## Backend: modelo y reglas

- **Fuente de verdad**: `matches` + `match_participants` (+ `match_scorers`). Nada de contadores mutables: rankings y MMR se recalculan en cliente desde `league_snapshot`.
- Núcleo: `leagues`, `seasons` (reglas, `competition_kind` league|cup, `final_results` congelados), `players` (`account_id`), `league_memberships` (role `admin|player|scoreboard`), `user_profiles`, `audit_log`, `operations` (idempotencia), `registration_settings` (privada).
- Directo: `live_sessions` (una activa por liga, `state` JSON + `revision`), `competition_series`.
- Coins: `coin_settings/wallets/ledger/markets/bets/rewards/actions`, `coin_tickets/_legs/exclusions/spins`, `season_honours`.
- Tienda: `cosmetic_catalog`, `cosmetic_inventory`, `character_loadouts` (Realtime), `character_assets` (retratos privados), `season_recap_seen`.
- **RPC públicas** (grant a `authenticated`): `league_snapshot`, `save_match`, `admin_command`, `member_role`, `join_open_league`, `save_my_profile`, `live_session_command`, `king_session_command`, `coins_snapshot`, `coins_command`, `competition_command`, `shop_snapshot`, `shop_command`, `_coin_mine`. Patrón comando: `(league/season uuid, action text, payload jsonb)` + `operation_id` UUID + `revision` esperada.
- **Helpers `_xxx`**: privados, `revoke execute` a anon/authenticated.
- **RLS** activa en todas las tablas; el cliente solo tiene SELECT (filtrado por `member_role(league_id)`), salvo INSERT propio en `season_recap_seen`. Toda escritura va por RPC `SECURITY DEFINER` con `search_path=''`, que comprueban `auth.uid()` y membresía. Rol siempre desde `league_memberships`, nunca de metadatos.
- Realtime: `matches, players, seasons, league_memberships, live_sessions, king_sessions, character_loadouts`. La consulta (al reconectar, foco y polling) es la fuente de verdad, no el evento.
- **Patrón de evolución**: una migración nueva renombra la RPC anterior a helper privado y la envuelve, y empieza con un **guard de huella** `md5(prosrc)` que aborta si producción no tiene la versión esperada. Mantenlo en migraciones que reemplacen RPC existentes.
- **Nueva migración**: `supabase/migrations/YYYYMMDDHHMMSS_descripcion_snake.sql` (UTC; las 001–017 son legado). Transaccional (`begin; … commit;`), idempotente donde se pueda, sin datos reales. Añade su test PGlite en `tests/<x>-database.test.ts` (los tests aplican las migraciones en orden). Se aplica a mano en el SQL Editor tras revisión y se documenta en `docs/ACTIVACION.md` con commit y huellas.

## REGLAS CRÍTICAS

1. **Nunca** reejecutar migraciones ya aplicadas ni `bootstrap.sql` sobre producción. Comprueba en `docs/ACTIVACION.md` qué está aplicado. Un push **no** aplica migraciones; revertir código **no** revierte SQL.
2. `pnpm dev` y `src/data/backend-settings.json` apuntan a la **liga real**. Pruebas con escritura: otro proyecto Supabase vía `.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
3. No subir secretos: `.env*` (salvo `.env.example`), `firmware/futable-ttgo/secrets.h`, service_role, contraseñas, retratos/fotos de jugadores. La publishable key del JSON sí es pública.
4. Los datos demo (`src/demo/`) nunca llegan a producción ni a la BD.
5. Se trabaja directamente en `main` (sin ramas/PR). Push a `main` → `pages.yml` (test + build + auth + hosting) publica en GitHub Pages. `git pull --ff-only` antes, nunca `push --force`. Hay 3–4 colaboradores (vosuna01, Pol, Gilasu/Marc).
6. Nunca usar MCP/SQL con escritura contra `foogrwxbycncnifbwlpe` sin OK explícito.

## Convenciones

- TypeScript `strict`, sin `any` innecesario. Prettier 3.6.2 con config por defecto (no hay script: `pnpm exec prettier --write <archivos>`). Sin ESLint.
- Componentes PascalCase.tsx; dominio kebab-case.ts; tests `<tema>.test.ts` / `<tema>-database.test.ts` / `e2e/<flujo>.spec.ts`.
- Textos de UI, docs, comentarios «de por qué» y errores SQL en **español**. Algunos comentarios técnicos están en inglés; ambos se aceptan.
- CSS por módulo en `src/*.css` (o junto al componente); colores ABLE: turquesa `#1DA099`, verde `#B0CA62`, morado `#21193C`. Azul/rojo solo para equipos. Mulish + JetBrains Mono locales.
- Funcionalidad nueva sensible a producción detrás de flag `VITE_*` (se fija en el paso build de `pages.yml`).
- Escrituras siempre con UUID de operación reutilizable en reintentos; nunca reenvío automático.

## Novedades (`src/whats-new.ts`)

Obligatorio en todo cambio visible: si el diff toca `src/` o `public/` (salvo tests y el propio archivo), hay que cambiar `WHATS_NEW.id` (formato `AAAA-MM-DD-slug`) y reescribir 5–6 puntos como mucho, pensados para quien juega. Lo exigen el hook `pre-push` (vs `origin/main`) y `checks.yml` (vs `HEAD^`). Docs, migraciones o tests no lo piden. Se muestra una vez a quien ya usaba la app (localStorage `futable:whats-new-seen`).

## Firmware (`firmware/futable-ttgo/`)

- Placa LilyGO **T3 V1.3** (TTGO LoRa32, ESP32 + OLED SSD1306), `BOARD_VARIANT 3`. 4 pulsadores a GND con pull-up interno: GPIO 17, 4, 13, 23 (Barça def/del, Madrid def/del). Evitar 32/33, pines de arranque, LoRa y I²C.
- Arduino IDE, placa «TTGO LoRa32-OLED» (core Espressif). Librerías: U8g2, ArduinoJson v7. Monitor serie 115200. `BUTTON_TEST_ONLY 1` para validar cableado.
- `secrets.h` (copiar de `secrets.example.h`): WiFi 2,4 GHz, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, email/contraseña de una cuenta con rol `scoreboard` (ni personal ni admin), `LEAGUE_ID` opcional.
- Flujo: login password grant (relogin en 401) → REST `league_memberships`, `seasons`, `players` → poll `live_sessions` cada 2 s → `rpc/live_session_command` con `goal {team, delta, player}` y `result {winner}`, mismo `operation_id` al reintentar. Usa `session.season_id` y `state.target` (Liga y Copa pueden coexistir).
- **Cualquier cambio en el contrato de `live_session_command` o `state` debe seguir aceptando lo que envía el firmware.**

## Deuda técnica y partes frágiles

- `src/App.tsx` ~1.320 líneas (shell + navegación + estado + modales); `LiveTablet` ~1.080, `LiveMatch` ~950. Extraer por secciones antes de añadir más.
- CSS global enorme (`styles.css` 3.250, `premium/premiere/shop` >1.200 c/u), todo importado globalmente: colisiones de selectores fáciles.
- Despliegue: `pages.yml` publica sin pasar `test:e2e` ni `pnpm notes`; `checks.yml` corre en paralelo y no bloquea el deploy.
- Lógica duplicada cliente/servidor (MMR en `domain/mmr.ts` y `_mmr_ratings`/`_competition_ratings`; cuotas en `odds.ts`/`mmr-odds.ts` y `_coin_odds*`). Cambiar uno exige cambiar el otro y su test de paridad.
- Migraciones encadenadas que renombran y envuelven RPC (`coins_command` → varias capas): difícil leer qué hace hoy una RPC; mirar la última migración que la toca.
- `league_snapshot` carga todo el historial; MMR recorre todas las partidas en cada mercado. Escala bien a cientos, no a decenas de miles.
- Sesión de directo ↔ partidas se deduce por fecha en stats (`session-stats.ts`) aunque ya existe `matches.live_session_id`.
- PGlite no prueba bloqueos entre conexiones reales, ni Auth ni Realtime.
- Docs desfasadas: README (Vercel/«ESP32 fuera de alcance», Node 22 vs 24), `CONTRIBUTING.md` (ESP32 fuera de alcance), `TRASPASO-EQUIPO.md` (hosting Sites), `ACTIVACION.md` (firmware «no está en el repo»), README del firmware («ya no envía result», ejemplo con GPIO 32).
- `tsconfig.json` no incluye `playwright.auth/hosting.config.ts`; no hay linter ni script de formato.

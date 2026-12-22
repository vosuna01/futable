import { expect, test, type Page } from "@playwright/test";
import { createDemo } from "../../src/demo/data";
import { WHATS_NEW } from "../../src/whats-new";
/* Cierre guiado con el servidor interceptado: nunca toca la liga real. */
// Recorridos largos con figuras 3D: CI las pinta sin tarjeta gráfica.
test.describe.configure({ timeout: 90_000 });
const user = "92000000-0000-4000-8000-000000000001";
const seasonId = "92000000-0000-4000-8000-000000000002";
async function setup(page: Page, role: "admin" | "player" = "admin") {
  await page.routeWebSocket(
    "wss://foogrwxbycncnifbwlpe.supabase.co/**",
    () => {},
  );
  const data = createDemo();
  const season = data.seasons[0];
  Object.assign(season, {
    id: seasonId,
    name: "Temporada 2 · Liga Mediodía",
    competition_kind: "league",
    rating_epoch: "92000000-0000-4000-8000-000000000003",
    minimum_days: 3,
    starts_at: "2026-11-27",
    ends_at: null,
  });
  data.role = role;
  data.league.competitions_enabled = true;
  data.players[0].account_id = user;
  for (const [i, m] of data.matches.entries()) {
    m.season_id = seasonId;
    m.goal_target = 5;
    // Goles repartidos entre la pareja; en dos partidas falta algún autor.
    m.scorers = (["blue", "red"] as const).flatMap((team) => {
      const total = (team === "blue" ? m.blue_score : m.red_score) ?? 0;
      const pair = m.participants.filter((p) => p.team === team);
      const back = Math.floor(total / 3);
      return [
        { player_id: pair[0].player_id, goals: back },
        { player_id: pair[1].player_id, goals: total - back },
      ].filter((s) => s.goals);
    });
    if (i < 2) m.scorers.pop();
  }
  const state = {
    honours: [] as {
      season_id: string;
      published_at: string;
      awards: { title: string; players: { id: string; name: string }[] }[];
    }[],
    calls: [] as string[],
    seen: false,
    failPublish: false,
  };
  const auth = {
    access_token:
      "eyJhbGciOiJIUzI1NiJ9." +
      Buffer.from(JSON.stringify({ sub: user, exp: 4102444800 })).toString(
        "base64url",
      ) +
      ".fixture",
    refresh_token: "fixture",
    expires_at: 4102444800,
    expires_in: 99999999,
    token_type: "bearer",
    user: {
      id: user,
      email: "fixture@example.test",
      aud: "authenticated",
      role: "authenticated",
      app_metadata: {},
      user_metadata: {},
    },
  };
  await page.addInitScript(
    ({ auth, seen }) => {
      localStorage.setItem(
        "sb-foogrwxbycncnifbwlpe-auth-token",
        JSON.stringify(auth),
      );
      localStorage.setItem("futable:whats-new-seen", seen);
    },
    { auth, seen: WHATS_NEW.id },
  );
  await page.route(
    "https://foogrwxbycncnifbwlpe.supabase.co/**",
    async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        endpoint = url.pathname.split("/").pop() ?? "";
      if (req.method() === "OPTIONS")
        return route.fulfill({ status: 200, body: "" });
      let body: unknown = null,
        status = 200;
      if (url.pathname.includes("/auth/"))
        body = endpoint === "user" ? auth.user : auth;
      else if (endpoint === "league_memberships")
        body = [{ league_id: data.league.id }];
      else if (endpoint.startsWith("league_snapshot")) body = data;
      else if (endpoint === "season_recap_seen") {
        if (req.method() === "POST") state.seen = true;
        else body = state.seen ? [{ version: 2 }] : [];
      } else if (endpoint.startsWith("coins_snapshot"))
        body = {
          settings: null,
          player_id: data.players[0].id,
          wallet: null,
          standings: data.players.slice(0, 3).map((p, i) => ({
            id: p.id,
            player_id: p.id,
            name: p.name,
            balance: 340 - i * 40,
            score: 340 - i * 40,
          })),
          ledger: [],
          bets: [],
          market: null,
          honours: state.honours,
        };
      else if (endpoint === "admin_command") {
        const { p_action } = req.postDataJSON();
        state.calls.push(p_action);
        if (season.status === "closed") {
          status = 400;
          body = { code: "P0001", message: "Temporada ya cerrada" };
        } else {
          season.status = "closed";
          season.ends_at = new Date().toISOString().slice(0, 10);
          season.final_results = {
            rules: { ...season, final_results: null },
            matches: data.matches,
          };
          body = seasonId;
        }
      } else if (endpoint === "coins_command") {
        const { p_action, p_input } = req.postDataJSON();
        state.calls.push(p_action);
        if (state.failPublish) {
          state.failPublish = false;
          status = 500;
          body = { code: "XX000", message: "Fallo de prueba" };
        } else
          state.honours.push({
            season_id: p_input.season_id,
            published_at: new Date().toISOString(),
            awards: p_input.awards.map(
              (a: { title: string; players: string[] }) => ({
                title: a.title,
                players: a.players.map((id) => ({
                  id,
                  name: data.players.find((p) => p.id === id)!.name,
                })),
              }),
            ),
          });
      } else if (endpoint === "league_audit") body = [];
      await route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    },
  );
  return { data, season, state };
}
const ceremony = (page: Page) =>
  page.getByRole("dialog", { name: "Cierre de temporada · FutABLE" });
const go = async (page: Page, name: RegExp) => {
  if ((page.viewportSize()?.width ?? 0) < 900)
    await page.getByRole("button", { name: "Abrir menú" }).click();
  await page
    .getByRole("button", { name })
    .filter({ visible: true })
    .first()
    .click();
};

test("el administrador ve las comprobaciones y ensaya sin tocar nada", async ({
  page,
}) => {
  const { state } = await setup(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await go(page, /Administración/);
  const panel = page.locator(".season-closing");
  await expect(panel).toContainText("2 de 126 partidas tienen goles sin autor");
  await expect(panel).toContainText("goles por partido");
  await panel.getByRole("button", { name: "Ensayar la ceremonia" }).click();
  await expect(ceremony(page)).toContainText("ENSAYO · PROVISIONAL");
  await ceremony(page).getByRole("button", { name: "Saltar" }).click();
  expect(state.seen).toBe(false);
  expect(state.calls).toEqual([]);
});

test("cierra una sola vez, reintenta los premios y se abre la ceremonia", async ({
  page,
}) => {
  const { state } = await setup(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await go(page, /Administración/);
  const panel = page.locator(".season-closing");
  state.failPublish = true;
  await panel
    .getByRole("button", { name: "Cerrar y publicar premios" })
    .click();
  const confirm = page.getByRole("dialog", { name: "Cerrar la temporada" });
  const button = confirm.getByRole("button", {
    name: "Cerrar y publicar premios",
  });
  await expect(button).toBeDisabled();
  await confirm.getByRole("textbox").fill("cerrar");
  await button.click();
  // Cerrada pero sin premios: se reintenta sin cerrar dos veces.
  const retry = page
    .getByRole("dialog")
    .getByRole("button", { name: "Publicar los premios" });
  await expect(page.getByRole("dialog")).toContainText("Fallo de prueba", {
    timeout: 14_000,
  });
  await expect(ceremony(page)).toHaveCount(0);
  await retry.click();
  await expect(ceremony(page)).toBeVisible({ timeout: 14_000 });
  expect(state.honours).toHaveLength(1);
  expect(state.honours[0].awards.map((a) => a.title)).toContain("Bota de Oro");

  await ceremony(page)
    .getByRole("button", { name: /Bota de Oro$/ })
    .click();
  await expect(ceremony(page).locator(".ceremony-plate")).toContainText(
    "GOLES POR PARTIDO",
  );
  await ceremony(page).getByRole("button", { name: "Saltar" }).click();
  await expect.poll(() => state.seen, { timeout: 14_000 }).toBe(true);
});

test("entre temporadas, Inicio enseña al campeón y permite repetirla", async ({
  page,
}) => {
  const { data, season, state } = await setup(page, "player");
  season.status = "closed";
  season.ends_at = new Date().toISOString().slice(0, 10);
  state.seen = true;
  state.honours.push({
    season_id: seasonId,
    published_at: new Date().toISOString(),
    awards: [
      {
        title: "Campeón de liga",
        players: [{ id: data.players[1].id, name: data.players[1].name }],
      },
    ],
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const card = page.locator(".season-closed-card");
  await expect(card).toContainText("campeón de liga", { timeout: 14_000 });
  await expect(ceremony(page)).toHaveCount(0);
  await card.click();
  await expect(ceremony(page)).toBeVisible();
});

test("un jugador no ve la ceremonia hasta que hay premios", async ({
  page,
}) => {
  const { data, season, state } = await setup(page, "player");
  season.status = "closed";
  season.ends_at = new Date().toISOString().slice(0, 10);
  await page.clock.install();
  await page.goto("/");
  await expect(page.locator(".season-closed-card")).toContainText(
    "Preparando los premios",
    { timeout: 14_000 },
  );
  await expect(ceremony(page)).toHaveCount(0);
  state.honours.push({
    season_id: seasonId,
    published_at: new Date().toISOString(),
    awards: [
      {
        title: "Campeón de liga",
        players: [{ id: data.players[1].id, name: data.players[1].name }],
      },
    ],
  });
  await page.clock.runFor(16_000);
  await expect(ceremony(page)).toBeVisible();
});

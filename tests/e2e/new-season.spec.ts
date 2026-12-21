import { test, expect, type Page } from "@playwright/test";
import { createServer } from "node:http";
import { createDemo } from "../../src/demo/data";
import { COSMETICS } from "../../src/domain/cosmetics";
import {
  emptyState,
  join,
  startCourt,
  scoreGoal,
  rotate,
  type LiveSession,
} from "../../src/domain/live";
import type { Season } from "../../src/domain/types";
import { WHATS_NEW } from "../../src/whats-new";
const user = "91000000-0000-4000-8000-000000000001";
async function setup(page: Page, retiredOwned = false, initialBalance = 100) {
  // The fake Auth fixture must not open real production Realtime connections.
  await page.routeWebSocket(
    "wss://foogrwxbycncnifbwlpe.supabase.co/**",
    () => {},
  );
  const data = createDemo();
  const old = data.seasons[0];
  old.status = "closed";
  const next = {
    ...old,
    id: "91000000-0000-4000-8000-000000000002",
    status: "active" as const,
    name: "Temporada 2 · Liga Mediodía",
    competition_kind: "league" as const,
    rating_epoch: "91000000-0000-4000-8000-000000000003",
    minimum_days: 3,
    final_results: null,
  };
  data.seasons = [next, old];
  data.league.competitions_enabled = true;
  data.players[0].account_id = user;
  for (const p of data.players.slice(0, 3))
    p.avatar_url =
      'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="32" height="32"%3E%3Crect width="32" height="32" fill="%231da099"/%3E%3C/svg%3E';
  data.loadouts = {};
  let seen = false,
    balance = initialBalance;
  const owned: string[] = retiredOwned ? ["glasses"] : [];
  let equipped: string[] = retiredOwned ? ["glasses"] : [];
  let appearance: import("../../src/domain/appearance").Appearance | undefined;
  const wallet = {
    id: "wallet",
    player_id: data.players[0].id,
    balance,
    score: initialBalance,
    name: data.players[0].name,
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
        endpoint = url.pathname.split("/").pop();
      let body: unknown = null;
      if (req.method() === "OPTIONS")
        return route.fulfill({ status: 200, body: "" });
      if (url.pathname.includes("/auth/"))
        body = endpoint === "user" ? auth.user : auth;
      else if (endpoint === "league_memberships")
        body = [{ league_id: data.league.id }];
      else if (endpoint?.startsWith("league_snapshot")) body = data;
      else if (endpoint === "live_sessions") body = null;
      else if (endpoint === "season_recap_seen") {
        if (req.method() === "POST") {
          seen = true;
          body = null;
        } else body = seen ? [{ version: 1 }] : [];
      } else if (endpoint?.startsWith("coins_snapshot"))
        body = {
          settings: {
            enabled: true,
            initial: 100,
            win_bonus: 5,
            max_stake: 25,
          },
          player_id: data.players[0].id,
          wallet: { ...wallet, balance },
          standings: [{ ...wallet, balance }],
          ledger: [],
          bets: [],
          market: null,
          honours: [
            {
              season_id: old.id,
              published_at: new Date().toISOString(),
              awards: [
                {
                  title: "Campeón de liga",
                  players: [
                    { id: data.players[0].id, name: data.players[0].name },
                  ],
                },
              ],
            },
          ],
        };
      else if (endpoint === "shop_snapshot")
        body = {
          player_id: data.players[0].id,
          catalog: COSMETICS.map((c) => ({
            ...c,
            enabled: !retiredOwned || c.id !== "glasses",
            reward_only: c.id.startsWith("vip-"),
          })),
          owned,
          equipped,
          appearance,
        };
      else if (endpoint === "shop_command") {
        const { p_action, p_input } = req.postDataJSON();
        if (p_action === "buy") {
          owned.push(p_input.item_id);
          balance -= COSMETICS.find((c) => c.id === p_input.item_id)!.cost;
          if (
            [
              "visor-cordoba",
              "shirt-rayo",
              "boots-grip",
              "base-saque",
            ].includes(p_input.item_id)
          )
            expect(p_input.supported_items).toContain(p_input.item_id);
        } else {
          equipped = p_input.items;
          data.loadouts = { [data.players[0].id]: equipped };
          if (p_input.appearance) {
            appearance = p_input.appearance;
            data.appearances = { [data.players[0].id]: appearance! };
          }
        }
      } else throw Error("Unexpected backend request: " + req.url());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    },
  );
  return { data, seen: () => seen, balance: () => balance };
}

test("active scoreboard loads even while the previous session request is stalled", async ({
  page,
}) => {
  const { data } = await setup(page);
  const state = startCourt(
    join(
      emptyState(),
      data.players.slice(0, 4).map((p) => p.id),
    ),
    {
      red: { defender: data.players[0].id, forward: data.players[1].id },
      blue: { defender: data.players[2].id, forward: data.players[3].id },
    },
  );
  const k = {
    id: "95000000-0000-4000-8000-000000000001",
    league_id: data.league.id,
    season_id: data.seasons[0].id,
    owner_id: user,
    status: "active",
    revision: 1,
    state,
  };
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/rest/v1/live_sessions?*", async (route) => {
    const closed = route.request().url().includes("eq.closed");
    if (closed) await held;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(closed ? null : k),
    });
  });
  try {
    await page.goto("/?tablet");
    await expect(
      page.getByLabel(`Gol de ${data.players[0].name}`, { exact: true }),
    ).toBeEnabled({ timeout: 2000 });
  } finally {
    release();
  }
});

test("confirmed goals stay usable while the League refresh is stalled, and pending goals remain locked", async ({
  page,
}) => {
  const { data } = await setup(page);
  let k: any = {
    id: "95000000-0000-4000-8000-000000000002",
    league_id: data.league.id,
    season_id: data.seasons[0].id,
    owner_id: user,
    status: "active",
    revision: 1,
    state: startCourt(
      join(
        emptyState(),
        data.players.slice(0, 4).map((p) => p.id),
      ),
      {
        red: { defender: data.players[0].id, forward: data.players[1].id },
        blue: { defender: data.players[2].id, forward: data.players[3].id },
      },
    ),
  };
  let holdLeague = false,
    holdGoal = false,
    goalCalls = 0;
  let releaseLeague!: () => void, releaseGoal!: () => void;
  const leagueGate = new Promise<void>((r) => (releaseLeague = r)),
    goalGate = new Promise<void>((r) => (releaseGoal = r));
  await page.route("**/rest/v1/live_sessions?*", async (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        route.request().url().includes("eq.closed") ? null : k,
      ),
    }),
  );
  await page.route("**/rest/v1/rpc/league_snapshot*", async (route) => {
    if (holdLeague) await leagueGate;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });
  await page.route("**/rest/v1/rpc/live_session_command", async (route) => {
    const { p_action, p_input } = route.request().postDataJSON();
    if (p_action === "goal") {
      goalCalls++;
      if (holdGoal) await goalGate;
      k = {
        ...k,
        state: scoreGoal(k.state, p_input.team, p_input.delta, p_input.player),
      };
    } else if (p_action === "result")
      k = { ...k, last_match: "qa", state: rotate(k.state, p_input.winner, 0) };
    else throw Error("Unexpected " + p_action);
    k = { ...k, revision: k.revision + 1 };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(k),
    });
  });
  try {
    await page.goto("/?tablet");
    const scorer = page.getByLabel(`Gol de ${data.players[0].name}`, {
      exact: true,
    });
    await expect(scorer).toBeEnabled();
    holdLeague = true;
    // Supabase emits SIGNED_IN again when the same account refreshes/focuses.
    // A slow background reload must not replace the entire app with a spinner.
    await page.evaluate(async () => {
      const path = "/src/data/supabase.ts";
      const { supabase } = await import(/* @vite-ignore */ path);
      const session = JSON.parse(
        localStorage.getItem("sb-foogrwxbycncnifbwlpe-auth-token")!,
      );
      await supabase.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      });
    });
    await expect(scorer).toBeEnabled({ timeout: 2000 });
    await scorer.click();
    await expect(scorer).toBeEnabled({ timeout: 2000 });
    await expect(page.getByLabel("Goles Madrid", { exact: true })).toHaveText(
      "1",
    );
    holdGoal = true;
    await scorer.click();
    await expect(scorer).toBeDisabled();
    await expect.poll(() => goalCalls).toBe(2);
    releaseGoal();
    await expect(scorer).toBeEnabled({ timeout: 2000 });
    holdGoal = false;
    await scorer.click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirmar", exact: true })
      .click();
    await expect(scorer).toBeEnabled({ timeout: 2000 });
    await expect(page.getByLabel("Goles Madrid", { exact: true })).toHaveText(
      "0",
    );
  } finally {
    releaseGoal();
    releaseLeague();
  }
});

test("an interrupted goal response unlocks the tablet and retries without scoring twice", async ({
  page,
}) => {
  test.setTimeout(60000);
  const { data } = await setup(page);
  let k: LiveSession = {
    id: "95000000-0000-4000-8000-000000000003",
    league_id: data.league.id,
    season_id: data.seasons[0].id,
    owner_id: user,
    status: "active",
    revision: 1,
    state: startCourt(
      join(
        emptyState(),
        data.players.slice(0, 4).map((p) => p.id),
      ),
      {
        red: { defender: data.players[0].id, forward: data.players[1].id },
        blue: { defender: data.players[2].id, forward: data.players[3].id },
      },
    ),
    last_match: null,
    last_before: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  const attempts: Record<string, unknown>[] = [];
  // A real HTTP response delivers headers and half its JSON, then stops.
  // Route.fulfill cannot reproduce a stalled response body.
  const server = createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }
    let body = "";
    req.on("data", (part) => {
      body += part;
    });
    req.on("end", () => {
      const { p_input } = JSON.parse(body);
      attempts.push(p_input);
      k = {
        ...k,
        revision: k.revision + 1,
        state: scoreGoal(k.state, p_input.team, p_input.delta, p_input.player),
      };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.write('{"revision":');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  await page.addInitScript((port) => {
    const send = window.fetch.bind(window);
    let first = true;
    window.fetch = (input, init) => {
      if (first && String(input).endsWith("/rpc/live_session_command")) {
        first = false;
        return send(`http://127.0.0.1:${port}/partial`, init);
      }
      return send(input, init);
    };
  }, port);
  await page.route("**/rest/v1/live_sessions?*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        route.request().url().includes("eq.closed") ? null : k,
      ),
    }),
  );
  await page.route("**/rest/v1/rpc/live_session_command", async (route) => {
    const { p_input } = route.request().postDataJSON();
    attempts.push(p_input);
    // The operation was saved before its first response got lost.
    expect(p_input).toEqual(attempts[0]);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(k),
    });
  });
  try {
    await page.goto("/?tablet");
    const scorer = page.getByLabel(`Gol de ${data.players[0].name}`, {
      exact: true,
    });
    await expect(scorer).toBeEnabled();
    await scorer.click();
    await expect(scorer).toBeDisabled();
    await expect(
      page.getByText(/La conexión ha tardado demasiado/),
    ).toBeVisible({ timeout: 20000 });
    await expect(scorer).toBeEnabled();
    await scorer.click();
    await expect(scorer).toBeEnabled();
    await expect(page.getByLabel("Goles Madrid", { exact: true })).toHaveText(
      "1",
    );
    expect(attempts).toHaveLength(2);
    expect(k.state.goal_log).toHaveLength(1);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("switches to the daily Cup, scores on tablet and displays the champion trophy", async ({
  page,
}) => {
  const { data } = await setup(page);
  const leagueSeason = data.seasons[0];
  let cup: Season | undefined,
    k: LiveSession | null = null;
  const commands: string[] = [];
  await page.addInitScript(() => {
    (window as any).__futableArrivalLineup = true;
  });
  await page.route("**/rest/v1/live_sessions?*", async (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        route.request().url().includes("eq.closed") ? null : k,
      ),
    }),
  );
  await page.route("**/rest/v1/rpc/competition_command", async (route) => {
    const { p_action, p_input } = route.request().postDataJSON();
    commands.push(p_action);
    if (p_action === "cup.create") {
      cup = {
        ...leagueSeason,
        id: "91000000-0000-4000-8000-000000000004",
        name: p_input.name,
        target: p_input.target,
        competition_kind: "cup",
        starts_at: "2026-12-07",
        ends_at: "2026-12-07",
      };
      data.seasons.unshift(cup);
    } else if (p_action === "cup.activate") {
      k = {
        id: "91000000-0000-4000-8000-000000000005",
        league_id: data.league.id,
        season_id: cup!.id,
        owner_id: user,
        status: "active",
        revision: 1,
        last_match: null,
        last_before: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        state: {
          ...join(
            emptyState(),
            data.players.slice(0, 4).map((p) => p.id),
          ),
          target: 2,
        },
      };
    } else if (p_action === "cup.final")
      k = {
        ...k!,
        state: { ...k!.state, cup_final: true },
        revision: k!.revision + 1,
      };
    else if (p_action === "cup.close") {
      cup!.status = "closed";
      k = null;
    } else throw Error("Unexpected competition action " + p_action);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(cup!.id),
    });
  });
  await page.route("**/rest/v1/rpc/live_session_command", async (route) => {
    const { p_action, p_input } = route.request().postDataJSON();
    expect(p_input.season_id).toBe(cup!.id);
    commands.push(p_action);
    if (p_action === "start")
      k = { ...k!, state: startCourt(k!.state, p_input.lineup) };
    else if (p_action === "goal")
      k = {
        ...k!,
        state: scoreGoal(k!.state, p_input.team, p_input.delta, p_input.player),
      };
    else if (p_action === "result") {
      const side = k!.state.court![p_input.winner as "red"];
      cup!.cup_result = {
        winner: p_input.winner,
        players: [side.defender.id, side.forward.id],
        match_id: "qa",
        wins: { red: 1, blue: 0 },
      };
      k = {
        ...k!,
        last_match: "qa",
        state: {
          ...k!.state,
          court: null,
          queue: [],
          goals: { red: 0, blue: 0 },
          goal_log: [],
        },
      };
    } else throw Error("Unexpected live action " + p_action);
    k = { ...k!, revision: k!.revision + 1 };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(k),
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Saltar", exact: true }).click();
  await page
    .getByRole("button", { name: "+ Crear Copa Afterwork", exact: true })
    .click();
  await page
    .getByLabel("Nombre de la Copa", { exact: true })
    .fill("Copa del lunes");
  await page.getByLabel("Goles por partida", { exact: true }).selectOption("2");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Crear Copa", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Jugar esta Copa en la mesa" })
    .click();
  await page
    .getByRole("button", { name: "Activar Copa en la mesa", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Centro de competiciones" }),
  ).toContainText("Copa del lunes");
  await page
    .getByRole("button", { name: /Modo tablet|Marcador de pared/ })
    .click();
  await page
    .getByRole("button", { name: "Empezar partida", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Empezar", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "Gestionar Liga y Copa Afterwork",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Liga Mediodía", exact: true })
    .click();
  await page.getByRole("button", { name: "Preparar la final del día" }).click();
  await page
    .getByRole("dialog", { name: "La final del día", exact: true })
    .getByRole("button", { name: "Empezar final", exact: true })
    .click();
  await expect(page.locator(".competition-context")).toContainText(
    "FINAL DE COPA",
  );
  await page.screenshot({
    path: test.info().outputPath("cup-in-play.png"),
    fullPage: true,
  });
  const scorer = page.getByLabel(`Gol de ${data.players[0].name}`, {
    exact: true,
  });
  await scorer.click();
  await expect(page.getByLabel("Goles Madrid", { exact: true })).toHaveText(
    "1",
  );
  await scorer.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirmar", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Campeones de la Copa" }),
  ).toContainText(data.players[0].name);
  await expect(
    page.getByRole("region", { name: "Campeones de la Copa" }),
  ).toContainText(data.players[1].name);
  await expect(
    page.getByText("Faltan 4 para empezar.", { exact: true }),
  ).not.toBeVisible();
  await page.screenshot({
    path: test.info().outputPath("cup-champions.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", {
      name: "Gestionar Liga y Copa Afterwork",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Terminar Copa y volver a Liga" }),
  ).toBeVisible();
  expect(commands).toEqual([
    "cup.create",
    "cup.activate",
    "start",
    "cup.final",
    "goal",
    "goal",
    "result",
  ]);
  await page
    .getByRole("button", { name: "Terminar Copa y volver a Liga" })
    .click();
  await expect(
    page.getByText("No hay partida en directo.", { exact: true }),
  ).toBeVisible();
});
test("first opening shows recap, explains reset and remembers dismissal", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("La pista");
  await dialog.getByRole("button", { name: "Pausar", exact: true }).click();
  await dialog.getByLabel("Escena siguiente").click();
  await expect(dialog).toContainText("Campeón de liga");
  await dialog.getByLabel("Escena siguiente").click();
  await expect(dialog).toContainText(state.data.players[0].name);
  await dialog.getByLabel("Escena siguiente").click();
  await expect(dialog).toContainText("de 1000.");
  await dialog.getByLabel("Escena siguiente").click();
  await expect(
    dialog.getByRole("button", {
      name: `Ver personaje de ${state.data.players[0].name}`,
    }),
  ).toBeVisible();
  await dialog.getByLabel("Escena siguiente").click();
  await dialog
    .getByRole("button", { name: "Entrar en la nueva temporada" })
    .click();
  await expect(dialog).not.toBeVisible();
  expect(state.seen()).toBe(true);
  await page.reload();
  await expect(dialog).not.toBeVisible();
  // Volver a verlo ya no se ofrece arriba del todo, sino en su temporada.
  await page
    .getByRole("button", { name: "Club", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Temporadas", exact: true }).click();
  await expect(
    page
      .locator(".club-seasons li")
      .filter({ hasText: state.data.seasons[1].name })
      .getByRole("button", { name: /Ver cierre e intro/ }),
  ).toBeVisible();
});

test("Novedades wait for the premiere and stay open once the T2 data loads", async ({
  page,
}) => {
  await setup(page);
  // Quien ya usaba la app y no ha visto estas notas.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("e2e-primed")) {
      localStorage.setItem("futable:whats-new-seen", "anteriores");
      sessionStorage.setItem("e2e-primed", "1");
    }
  });
  await page.goto("/");
  const premiere = page.getByRole("dialog", {
    name: "Nueva temporada · FutABLE",
  });
  await premiere.getByRole("button", { name: "Saltar", exact: true }).click();
  await expect(premiere).toBeHidden();
  const notes = page.getByRole("dialog", { name: WHATS_NEW.title });
  await expect(notes).toBeVisible();
  // Antes se cerraban solas al llegar los datos de la temporada 2.
  await page.waitForTimeout(1500);
  await expect(notes).toBeVisible();
  await expect(notes.getByText(WHATS_NEW.items[0].title)).toBeVisible();
  await notes.getByRole("button", { name: "¡Entendido!" }).click();
  await expect(notes).toBeHidden();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Club", exact: true }).first(),
  ).toBeAttached();
  await expect(notes).toHaveCount(0);
});

test("wardrobe filters, collection and slots keep a coherent preview", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Saltar", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Club", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: /Vestuario · Personalizar/ }).click();
  await page.getByRole("button", { name: /Mi colección/ }).click();
  await expect(page.locator(".wardrobe-empty")).toContainText(
    "Tu colección empieza aquí",
  );
  await page.getByRole("button", { name: /Explorar la tienda/ }).click();
  await expect(page.locator(".shop-item")).toHaveCount(COSMETICS.length);
  await page.getByRole("button", { name: "Cabeza", exact: true }).click();
  await expect(page.locator(".shop-item")).toHaveCount(
    COSMETICS.filter((c) => c.slot === "head").length,
  );
  await page
    .locator(".shop-item")
    .filter({ hasText: "Gorra ABLE" })
    .getByRole("button", { name: "Probar", exact: true })
    .click();
  await page
    .locator(".shop-item")
    .filter({ hasText: "Corona del Rey" })
    .getByRole("button", { name: "Probar", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Quitar Corona del Rey", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Quitar Gorra ABLE", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.locator(".shop-item").filter({ hasText: "Corona del Rey" }),
  ).toContainText("Te faltan 50 coins");
  await page.getByRole("button", { name: "Ampliar personaje" }).click();
  await expect(page.getByRole("dialog")).toContainText("Vista previa");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cerrar", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Volver a mi conjunto", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Quitar Corona del Rey", exact: true }),
  ).toHaveCount(0);
});

test("reduced motion keeps every scene visible and allows choosing a player", async ({
  page,
}) => {
  const state = await setup(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("button", { name: "Animar", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Ir a escena 2: El podio" }).click();
  await expect(dialog.locator(".premiere-scene")).toHaveCSS("opacity", "1");
  await expect(dialog.locator(".premiere-plinth")).toBeVisible();
  await dialog
    .getByRole("button", { name: "Ir a escena 5: El equipo" })
    .click();
  await dialog
    .getByRole("button", {
      name: `Ver personaje de ${state.data.players[1].name}`,
    })
    .click();
  await expect(dialog.locator(".premiere-cast-name")).toContainText(
    state.data.players[1].name,
  );
  expect(await dialog.evaluate((el) => el.scrollWidth <= innerWidth)).toBe(
    true,
  );
  await dialog.getByRole("button", { name: "Saltar", exact: true }).click();
  await expect(dialog).not.toBeVisible();
});
test("shop previews, confirms purchase and equips without reducing coins score", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Saltar", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Club", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: /Vestuario · Personalizar/ }).click();
  const item = page.locator(".shop-item").filter({ hasText: "Gafas Pro" });
  await item.getByRole("button", { name: "Probar", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Guardar conjunto" }),
  ).toBeDisabled();
  await item.getByRole("button", { name: "Comprar", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("40 coins");
  await page
    .getByRole("button", { name: "Confirmar compra · 40 coins" })
    .click();
  await expect(item).toContainText("En tu inventario");
  expect(state.balance()).toBe(60);
  await page.getByRole("button", { name: "Guardar conjunto" }).click();
  await expect(page.getByRole("status")).toContainText("Conjunto guardado");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("retired owned pieces remain in collection without going on sale again", async ({
  page,
}) => {
  await setup(page, true);
  await page.goto("/");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Saltar", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Club", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: /Vestuario · Personalizar/ }).click();
  await expect(
    page.locator(".shop-item").filter({ hasText: "Gafas Pro" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /Mi colección/ }).click();
  const piece = page.locator(".shop-item").filter({ hasText: "Gafas Pro" });
  await expect(piece).toContainText("En tu inventario");
  await expect(
    piece.getByRole("button", { name: "Comprar", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Quitar Gafas Pro", exact: true })
    .click();
  await page.getByRole("button", { name: "Guardar conjunto" }).click();
  await expect(page.getByRole("status")).toContainText("Conjunto guardado");
  await piece.getByRole("button", { name: "Probar", exact: true }).click();
  await page.getByRole("button", { name: "Guardar conjunto" }).click();
  await expect(page.getByRole("status")).toContainText("Conjunto guardado");
});

test("buys a weekly novelty only with a renderer that supports it", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Saltar", exact: true }).click();
  await page
    .getByRole("button", { name: "Club", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: /Vestuario · Personalizar/ }).click();
  const piece = page.locator(".shop-item").filter({ hasText: "Visor Córdoba" });
  await piece.getByRole("button", { name: "Probar", exact: true }).click();
  await piece.getByRole("button", { name: "Comprar", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirmar compra · 65 coins" })
    .click();
  await expect(piece).toContainText("En tu inventario");
  expect(state.balance()).toBe(35);
  await page.getByRole("button", { name: "Guardar conjunto" }).click();
  await expect(page.getByRole("status")).toContainText("Conjunto guardado");
});

test("edits a free modular character and restores the appearance after reload", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Saltar", exact: true }).click();
  await page
    .getByRole("button", { name: "Club", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: /Vestuario · Personalizar/ }).click();
  await page.getByRole("button", { name: "Mi muñeco", exact: true }).click();
  const editor = page.getByRole("region", { name: "Editor de personaje" });
  await editor
    .getByRole("button", { name: "Crear mi rostro", exact: true })
    .click();
  await editor.getByRole("button", { name: "Pelo", exact: true }).click();
  await editor.getByRole("button", { name: "Recogido", exact: true }).click();
  await editor
    .getByRole("button", { name: "Color de pelo 4", exact: true })
    .click();
  await editor.getByRole("button", { name: "Equipación", exact: true }).click();
  await editor.getByRole("button", { name: "Camiseta 4", exact: true }).click();
  await editor.getByLabel("Tu dorsal").fill("7");
  await page
    .getByRole("button", { name: "Guardar conjunto", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Conjunto guardado");
  expect(state.balance()).toBe(100);
  expect(state.data.appearances?.[state.data.players[0].id]).toMatchObject({
    face: "custom",
    hair: "curls",
    hairColor: "#d6b36a",
    shirt: "#a32944",
    number: 7,
  });
  await page.reload();
  await page
    .getByRole("button", { name: "Club", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: /Vestuario · Personalizar/ }).click();
  await page.getByRole("button", { name: "Mi muñeco", exact: true }).click();
  await editor.getByRole("button", { name: "Pelo", exact: true }).click();
  await expect(
    editor.getByRole("button", { name: "Recogido", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.locator(".shop-character .modular-character canvas"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Conjunto guardado", exact: true }),
  ).toBeDisabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("purchases and equips a goal celebration while VIP rewards cannot be bought", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Saltar", exact: true }).click();
  await page
    .getByRole("button", { name: "Club", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: /Vestuario · Personalizar/ }).click();
  const vip = page.locator('.shop-item[data-item="vip-boots"]');
  await expect(vip).toContainText("Premio de temporada");
  await expect(
    vip.getByRole("button", { name: "Comprar", exact: true }),
  ).toHaveCount(0);
  const piece = page.locator('.shop-item[data-item="celebration-salute"]');
  await piece.getByRole("button", { name: "Probar", exact: true }).click();
  await expect(
    page
      .locator(".wardrobe-poses")
      .getByRole("button", { name: "Gol", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Guardar conjunto", exact: true }),
  ).toBeDisabled();
  await piece.getByRole("button", { name: "Comprar", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirmar compra · 60 coins" })
    .click();
  await expect(piece).toContainText("En tu inventario");
  await page
    .getByRole("button", { name: "Guardar conjunto", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Conjunto guardado");
  expect(state.balance()).toBe(40);
  expect(state.data.loadouts?.[state.data.players[0].id]).toContain(
    "celebration-salute",
  );
});

for (const flat of [false, true])
  test(`weekly Saque outfit purchases, saves and reloads in ${flat ? "SVG" : "3D"}`, async ({
    page,
  }) => {
    test.setTimeout(75000);
    const state = await setup(page, false, 300);
    if (flat)
      await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (
          this: HTMLCanvasElement,
          type: string,
          ...args: any[]
        ) {
          if (
            type === "webgl" ||
            type === "webgl2" ||
            type === "experimental-webgl"
          )
            return null;
          return (original as any).call(this, type, ...args);
        } as any;
      });
    await page.goto("/");
    await page.getByRole("button", { name: "Saltar", exact: true }).click();
    const shop = async () => {
      await page
        .getByRole("button", { name: "Club", exact: true })
        .filter({ visible: true })
        .first()
        .click();
      await page
        .getByRole("button", { name: /Vestuario · Personalizar/ })
        .click();
    };
    await shop();
    await expect(
      page.getByRole("heading", { name: "Saque de honor" }),
    ).toBeVisible();
    for (const [name, cost] of [
      ["Camiseta Rayo", 80],
      ["Grip de pista", 65],
      ["Base Saque", 95],
    ] as const) {
      const card = page.locator(".shop-item").filter({ hasText: name });
      await card.getByRole("button", { name: "Probar", exact: true }).click();
      await card.getByRole("button", { name: "Comprar", exact: true }).click();
      await page
        .getByRole("button", {
          name: `Confirmar compra · ${cost} coins`,
          exact: true,
        })
        .click();
      await expect(card).toContainText("En tu inventario");
    }
    expect(state.balance()).toBe(60);
    await page
      .getByRole("button", { name: "Guardar conjunto", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText("Conjunto guardado");
    await page.reload();
    await shop();
    for (const name of ["Camiseta Rayo", "Grip de pista", "Base Saque"])
      await expect(
        page.getByRole("button", { name: `Quitar ${name}`, exact: true }),
      ).toBeVisible();
    await expect(
      page.locator(
        flat
          ? ".shop-character .flat-character"
          : ".shop-character canvas[data-rendered=true]",
      ),
    ).toBeVisible();
    if (flat)
      await expect(
        page.locator(".shop-character .flat-character"),
      ).toContainText("10");
  });

test("keeps the equipped modular appearance visible without WebGL", async ({
  page,
}) => {
  await setup(page);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...args: any[]
    ) {
      if (
        type === "webgl2" ||
        type === "webgl" ||
        type === "experimental-webgl"
      )
        return null;
      return (original as any).call(this, type, ...args);
    } as any;
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Saltar", exact: true }).click();
  await page
    .getByRole("button", { name: "Club", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: /Vestuario · Personalizar/ }).click();
  await expect(page.locator(".shop-character .flat-character")).toBeVisible();
  await page.getByRole("button", { name: "Mi muñeco", exact: true }).click();
  const editor = page.getByRole("region", { name: "Editor de personaje" });
  await editor.getByRole("button", { name: "Equipación", exact: true }).click();
  await editor.getByRole("button", { name: "Camiseta 4", exact: true }).click();
  await page
    .getByRole("button", { name: "Guardar conjunto", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Conjunto guardado");
  await expect(
    page
      .locator('.shop-character .flat-character path[fill="#a32944"]')
      .first(),
  ).toBeVisible();
});

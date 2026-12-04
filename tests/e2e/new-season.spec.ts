import { test, expect, type Page } from "@playwright/test";
import { createDemo } from "../../src/demo/data";
import { COSMETICS } from "../../src/domain/cosmetics";
const user = "91000000-0000-4000-8000-000000000001";
async function setup(page: Page, retiredOwned = false) {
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
    balance = 100;
  const owned: string[] = retiredOwned ? ["glasses"] : [];
  let equipped: string[] = retiredOwned ? ["glasses"] : [];
  let appearance: import("../../src/domain/appearance").Appearance | undefined;
  const wallet = {
    id: "wallet",
    player_id: data.players[0].id,
    balance,
    score: 100,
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
    ({ auth }) => {
      localStorage.setItem(
        "sb-foogrwxbycncnifbwlpe-auth-token",
        JSON.stringify(auth),
      );
      localStorage.setItem("futable:whats-new-seen", "2026-11-25-sesion");
    },
    { auth },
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
      else if (endpoint === "league_snapshot") body = data;
      else if (endpoint === "live_sessions") body = null;
      else if (endpoint === "season_recap_seen") {
        if (req.method() === "POST") {
          seen = true;
          body = null;
        } else body = seen ? [{ version: 1 }] : [];
      } else if (endpoint === "coins_snapshot")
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
          if (p_input.item_id === "visor-cordoba")
            expect(p_input.supported_items).toContain("visor-cordoba");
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

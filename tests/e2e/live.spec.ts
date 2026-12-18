import { test, expect, type Page } from "@playwright/test";
/** Historial: en la barra lateral, o en el móvil dentro de Rankings. */
async function irAHistorial(page: Page) {
  const side = page
    .locator(".sidebar")
    .getByRole("button", { name: "Historial", exact: true });
  if (await side.isVisible()) return side.click();
  await page
    .locator(".bottom-nav")
    .getByRole("button", { name: "Rankings", exact: true })
    .click();
  await page
    .locator(".page-switch")
    .getByRole("button", { name: "Historial", exact: true })
    .click();
}
/** El acceso al directo: tarjeta en Inicio, barra lateral o botón Jugar. */
async function irADirecto(page: Page) {
  const card = page.locator(".live-entry");
  if (await card.count()) return card.click();
  await page
    .locator(".bottom-nav")
    .getByRole("button", { name: "Ir a la partida en directo" })
    .or(
      page
        .locator(".sidebar")
        .getByRole("button", { name: "Partida en directo" }),
    )
    .filter({ visible: true })
    .first()
    .click();
}

// The opening lineup is random; these tests rely on arrival order.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as { __futableArrivalLineup?: boolean }).__futableArrivalLineup =
      true;
  });
});
const names = [
  "Álvaro Martín",
  "Dani Romero",
  "Pablo Sánchez",
  "Miguel Torres",
  "Javi López",
];
// The picker fills Madrid first and Barça second, in arrival order.
const madrid = ".live-team.red";
const barca = ".live-team.blue";
/** Signs five players up, which is the queue size that forces the tie-break. */
async function signUp(page: Page, count = 5) {
  await page.goto("/");
  await page.getByRole("button", { name: "Explorar demostración" }).click();
  await irADirecto(page);
  await page
    .locator(".live-empty")
    .getByRole("button", { name: "Fitxo" })
    .click();
  for (const name of names.slice(1, count)) {
    await page.getByRole("button", { name: "Apuntar a alguien" }).click();
    await page.getByRole("dialog").getByRole("button", { name }).click();
  }
  await expect(page.locator(".live-queue")).toContainText(names[count - 1]);
}
async function start(page: Page) {
  await page.getByRole("button", { name: "Empezar partida" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Madrid · Defensa")).toContainText(names[0]);
  await dialog.getByRole("button", { name: "Empezar", exact: true }).click();
  await expect(dialog).not.toBeVisible();
}
/** The post hand-out opens as a dialog after every rotation. */
async function keepPosts(page: Page) {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Acaban de entrar");
  await expect(dialog).toContainText("Cerrar sesión del día");
  await dialog.getByRole("button", { name: "Así está bien" }).click();
  await expect(dialog).not.toBeVisible();
}

test("ficha, arranca por orden de llegada y rota dejando a uno esperando", async ({
  page,
}) => {
  await signUp(page);
  await expect(page.locator(".live-queue li").first()).toContainText(names[0]);
  await start(page);
  // The fifth stays behind while the first four take the court.
  await expect(page.locator(madrid)).toContainText(names[0]);
  await expect(page.locator(barca)).toContainText(names[2]);
  await expect(page.locator(".live-queue")).toContainText(names[4]);

  await page.getByRole("button", { name: "Gana Barça", exact: true }).click();
  // Winners hold their posts; the one who was waiting comes on.
  await expect(page.locator(barca)).toContainText(names[2]);
  await expect(page.locator(barca)).toContainText(names[3]);
  await expect(page.locator(madrid)).toContainText(names[4]);
  // One loser is back on already and the other waits a round.
  await expect(page.locator(".live-queue li")).toHaveCount(1);
  await keepPosts(page);

  await irAHistorial(page);
  await expect(page.locator(".history-grid .panel").first()).toContainText(
    "Victoria registrada sin marcador",
  );

  await irADirecto(page);
  await page.getByRole("button", { name: "Deshacer último resultado" }).click();
  await expect(page.locator(madrid)).toContainText(names[0]);
  await expect(page.locator(madrid)).toContainText(names[1]);
  await expect(page.locator(".live-queue")).toContainText(names[4]);
  await expect(
    page.getByRole("button", { name: "Deshacer último resultado" }),
  ).not.toBeVisible();
});

test("el marcador en vivo manda y se puede anular un gol", async ({ page }) => {
  await signUp(page, 4);
  await start(page);
  // El marcador vive dentro de la tarjeta de cada equipo.
  const board = page.locator(".live-teams");
  await expect(board.getByLabel("Goles Madrid")).toHaveText("0");
  const madridGoal = page.locator(`${madrid} .live-goal`);
  await madridGoal.click();
  await madridGoal.click();
  await expect(board.getByLabel("Goles Madrid")).toHaveText("2");
  await page.getByLabel("Anular gol de Madrid").click();
  await expect(board.getByLabel("Goles Madrid")).toHaveText("1");

  // The board has to agree with whoever you say won.
  await page.getByRole("button", { name: "Gana Barça", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("no coincide");
  await page.getByRole("button", { name: "Gana Madrid", exact: true }).click();
  await keepPosts(page);
  // A new match always starts from zero.
  await expect(board.getByLabel("Goles Madrid")).toHaveText("0");
  await irAHistorial(page);
  await expect(page.locator(".history-grid .panel").first()).toContainText("1");
});

test("la alineación se arma tocando dos puestos", async ({ page }) => {
  await signUp(page, 4);
  await page.getByRole("button", { name: "Empezar partida" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Madrid · Defensa")).toContainText(names[0]);
  // Two posts swap whoever stands in them, whichever side they belong to.
  await dialog.getByLabel("Madrid · Defensa").click();
  await dialog.getByLabel("Barça · Delantero").click();
  await expect(dialog.getByLabel("Barça · Delantero")).toContainText(names[0]);
  await expect(dialog.getByLabel("Madrid · Defensa")).toContainText(names[3]);
  await dialog.getByRole("button", { name: "Empezar", exact: true }).click();
  await expect(page.locator(barca)).toContainText(names[0]);
  await expect(page.locator(madrid)).toContainText(names[3]);
});

test("el pronóstico muestra probabilidades y dirige a las cuotas de coins", async ({
  page,
}) => {
  await signUp(page, 4);
  await start(page);
  const bet = page.locator(".live-bet");
  await expect(bet).toContainText("PRONÓSTICO DE LA PISTA");
  await expect(bet.locator(".live-bet-row b")).toHaveCount(2);
  const probabilities = (
    await bet.locator(".live-bet-row b").allInnerTexts()
  ).map((q) => Number(q.replace("%", "")));
  expect(probabilities.reduce((a, b) => a + b, 0)).toBe(100);
  await expect(bet.locator(".live-bet-row small").first()).toHaveText(
    /^Cuota \d+\.\d{2}$/,
  );
  await expect(bet.locator(".live-bet-row small").last()).toHaveText(
    /^Cuota \d+\.\d{2}$/,
  );
  await expect(bet).toContainText("Solo se puede apostar con 0–0");
});

test("la sesión resume tus números y deja el resumen en Inicio", async ({
  page,
}) => {
  await signUp(page, 4);
  await start(page);
  await page.getByRole("button", { name: "Gana Madrid", exact: true }).click();
  await keepPosts(page);

  await page.getByRole("button", { name: "Mi sesión actual" }).click();
  const panel = page.getByRole("dialog").locator(".session-stats");
  await expect(panel).toContainText(names[0]);
  // Una partida jugada por los cuatro, y la tabla los lista a todos.
  await expect(panel.locator(".session-table tbody tr")).toHaveCount(4);
  await expect(panel.locator(".session-table tbody tr.is-me")).toHaveCount(1);
  await expect(panel).toContainText("Tabla del día");
  await page.keyboard.press("Escape");

  // Al cerrar la sesión, Inicio enseña el resumen de la última.
  await page
    .getByRole("button", { name: "Cerrar sesión del día" })
    .first()
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cerrar sesión", exact: true })
    .click();
  await page
    .locator(".bottom-nav")
    .getByRole("button", { name: "Inicio" })
    .or(page.locator(".sidebar").getByRole("button", { name: "Inicio" }))
    .filter({ visible: true })
    .first()
    .click();
  // En Inicio es un botón que abre el mismo panel en un pop-up.
  await page.getByRole("button", { name: /Tu última sesión/ }).click();
  const last = page.getByRole("dialog").locator(".session-stats");
  await expect(last.locator(".session-table tbody tr")).toHaveCount(4);
  await expect(last.locator(".session-league-pos")).toBeVisible();
  await expect(last.locator(".session-figures")).toHaveCount(2);
});

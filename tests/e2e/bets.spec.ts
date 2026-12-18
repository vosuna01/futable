import { expect, test, type Page } from "@playwright/test";

// Pestaña Apuestas: partida abierta, boleto combinado y barra fija del boleto.
const names = ["Dani Romero", "Pablo Sánchez", "Miguel Torres", "Javi López"];

async function openMatch(page: Page) {
  await page.goto("/?tablet");
  await page.getByRole("button", { name: "Explorar demostración" }).click();
  for (const name of names) {
    await page.getByRole("button", { name: "Apuntar", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name }).click();
  }
  await page.getByRole("button", { name: "Empezar partida" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Empezar", exact: true })
    .click();
  await page.getByLabel("Salir del modo tablet").click();
  await page
    .getByRole("button", { name: "Apuestas", exact: true })
    .filter({ visible: true })
    .first()
    .click();
}

test("sin partida explica cuándo se abren las apuestas", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explorar demostración" }).click();
  await page
    .getByRole("button", { name: "Apuestas", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await expect(
    page.getByText("Ahora no hay ninguna partida abierta a apuestas"),
  ).toBeVisible();
  await expect(page.getByText("se cierran con el primer gol")).toBeVisible();
  await expect(page.locator(".bets-bar")).toHaveCount(0);
});

test("apuesta combinada desde la barra del boleto", async ({ page }) => {
  await openMatch(page);
  const match = page.getByRole("region", { name: "Partida abierta" });
  for (const name of names) await expect(match).toContainText(name);
  const before = Number(await page.locator(".bets-wallet strong").innerText());

  await page
    .locator(".bets-option")
    .filter({ hasText: "Madrid" })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Afina el marcador" }),
  ).toBeVisible();
  await page.locator(".bets-option").filter({ hasText: "3-1" }).click();
  await page.getByRole("button", { name: /¿Quién marcará\?/ }).click();
  await page
    .getByRole("button", { name: /^Dani Romero marca 2\+ goles/ })
    .click();

  const bar = page.getByRole("region", { name: "Resumen del boleto" });
  await expect(bar).toContainText("2 selecciones");
  await expect(bar).toBeInViewport();
  const slip = page.getByRole("region", { name: "Tu boleto" });
  await expect(slip).toContainText("Madrid 3-1");
  await expect(slip).toContainText("Dani Romero marca 2+ goles");

  await bar.getByRole("button", { name: "Apostar 5 coins" }).click();
  await expect(page.locator(".bets-wallet strong")).toHaveText(
    String(before - 5),
  );
  await expect(page.locator(".bets-mine li")).toContainText("Madrid 3-1");
  await expect(page.locator(".bets-mine li")).toContainText("si aciertas");
  await expect(page.getByText(/Puedes apostar 20 más/)).toBeVisible();
  await expect(page.locator(".bets-bar")).toHaveCount(0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > innerWidth,
  );
  expect(overflow).toBe(false);
});

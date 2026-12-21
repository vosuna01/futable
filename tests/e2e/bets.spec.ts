import { expect, test, type Page } from "@playwright/test";

// Pestaña Apuestas: partida abierta, boleto combinado y barra fija del boleto.
const names = ["Dani Romero", "Pablo Sánchez", "Miguel Torres", "Javi López"];

async function openMatch(page: Page) {
  await page.goto("/?tablet");
  await page.getByRole("button", { name: "Explorar demostración" }).click();
  await page.getByRole("button", { name: "Apuntar", exact: true }).click();
  for (const name of names)
    await page.getByRole("dialog").getByRole("button", { name }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Apuntar a / })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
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

test("la ruleta se abre a pantalla completa y frena en el premio que toca", async ({
  page,
}) => {
  // Un lunes: la ruleta solo gira entre semana.
  await page.clock.setFixedTime(new Date("2026-12-21T12:00:00+01:00"));
  await page.goto("/");
  await page.getByRole("button", { name: "Explorar demostración" }).click();
  await page
    .getByRole("button", { name: "Apuestas", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  const before = Number(await page.locator(".bets-wallet strong").innerText());
  await page.getByRole("button", { name: "Girar la ruleta" }).click();
  const wheel = page.getByRole("dialog", { name: "Ruleta del día" });
  await expect(wheel).toBeVisible();
  const done = wheel.getByRole("button", { name: "¡Genial!" });
  await expect(done).toBeVisible({ timeout: 8000 });
  const prize = Number(
    (await wheel.locator(".spin-prize").innerText()).match(/\d+/)![0],
  );
  // La flecha (arriba) señala el centro de la casilla del premio.
  const style = await wheel.locator(".bets-wheel-face").getAttribute("style");
  const angle = Number(style!.match(/rotate\(([-\d.]+)deg\)/)![1]);
  const slot = [1, 2, 3, 5, 10, 25].indexOf(prize);
  const off = (((angle + (slot + 0.5) * 60) % 360) + 360) % 360;
  expect(Math.min(off, 360 - off)).toBeLessThan(0.01);
  await expect(wheel).toContainText(`Ahora tienes ${before + prize} coins`);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await done.click();
  await expect(wheel).toHaveCount(0);
  await expect(
    page.getByText(`Hoy te ha tocado +${prize} coins`),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Ya giraste hoy" }),
  ).toBeDisabled();
});

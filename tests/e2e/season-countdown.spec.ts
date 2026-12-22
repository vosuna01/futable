import { test, expect } from "@playwright/test";
test("muestra la fecha y la cuenta atrás de Madrid y termina sin cerrar la temporada", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-11T12:00:00Z"));
  await page.goto("/");
  await page.getByRole("button", { name: "Explorar demostración" }).click();
  const banner = page.getByRole("region", { name: "Cierre de temporada" });
  await expect(banner).toContainText("viernes, 27 de noviembre");
  await expect(banner).toContainText("15:00 · resumen y premios");
  await expect(banner.getByRole("timer")).toHaveAttribute(
    "aria-label",
    "Quedan 16 días, 2 horas, 0 minutos y 0 segundos",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.clock.setFixedTime(new Date("2026-11-27T14:00:01Z"));
  await expect(banner).toContainText("Se acabó el juego");
  await expect(banner.getByRole("timer")).toHaveCount(0);
  // The compact mobile header hides this caption, but the season stays active.
  await expect(page.locator(".season-info")).toHaveText("TEMPORADA EN JUEGO");
});

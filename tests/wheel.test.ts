import { describe, expect, it } from "vitest";
import { wheelSlice, wheelStop } from "../src/domain/wheel";

describe("La ruleta frena en el premio que ha tocado", () => {
  it("la flecha cae en el centro de cada casilla, desde cualquier ángulo", () => {
    for (const start of [0, 17, 359, 1234.5, -90])
      for (let i = 0; i < 6; i++) {
        const end = wheelStop(start, i, 6, 0.6, 2500);
        expect(wheelSlice(end, 6)).toBe(i);
        // Centro exacto: a 30° de cada borde.
        expect((((end % 60) + 60) % 60).toFixed(6)).toBe("30.000000");
      }
  });

  it("frena hacia delante y sin tirón: recorre al menos v·T/3", () => {
    const end = wheelStop(100, 3, 6, 0.6, 2500);
    expect(end - 100).toBeGreaterThanOrEqual(500);
    expect(end - 100).toBeLessThan(500 + 360);
  });
});

import { describe, expect, it } from "vitest";
import { withStandingAvatars, type Wallet } from "../src/domain/coins";

const wallet = (player_id: string, extra: Partial<Wallet> = {}): Wallet => ({
  id: `w-${player_id}`,
  player_id,
  balance: 100,
  ...extra,
});

describe("fotos de la clasificación de coins", () => {
  const players = [
    { id: "a", avatar_url: "data:a" },
    { id: "b", avatar_url: null },
  ];

  it("rellena las fotos que no trae el resumen ligero", () => {
    const out = withStandingAvatars(
      { standings: [wallet("a"), wallet("b"), wallet("c")] },
      players,
    );
    expect(out.standings.map((w) => w.avatar_url)).toEqual([
      "data:a",
      null,
      null,
    ]);
  });

  it("respeta las que ya vienen del resumen completo y no copia si no hace falta", () => {
    const full = { standings: [wallet("a", { avatar_url: "data:old" })] };
    expect(withStandingAvatars(full, players)).toBe(full);
    expect(withStandingAvatars(null, players)).toBeNull();
  });
});

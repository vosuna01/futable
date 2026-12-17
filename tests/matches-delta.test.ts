import { describe, expect, it } from "vitest";
import {
  applyMatchesDelta,
  newestCreatedAt,
  type DeltaSnapshot,
} from "../src/domain/matches-delta";
import type { Match } from "../src/domain/types";

const match = (id: string, played: string, created = played) =>
  ({ id, played_at: played, created_at: created }) as Match;
const res = (
  mode: DeltaSnapshot["matches_mode"],
  matches: Match[] | null,
): DeltaSnapshot =>
  ({ matches, matches_hash: "h2", matches_mode: mode }) as DeltaSnapshot;

const a = match("a", "2026-12-16T13:00:00.5+00:00"),
  b = match("b", "2026-12-17T13:00:00.123456+00:00"),
  late = match(
    "c",
    "2026-12-15T10:00:00+00:00",
    "2026-12-17T18:00:00.000001+00:00",
  );

describe("partidas incrementales", () => {
  it("sin modo (función anterior) o en full usa lo que llega", () => {
    expect(applyMatchesDelta({ matches: [a] } as DeltaSnapshot, null)).toEqual([
      a,
    ]);
    expect(
      applyMatchesDelta(res("full", [b, a]), { hash: "h1", matches: [a] }),
    ).toEqual([b, a]);
  });

  it("same reutiliza lo guardado; sin caché pide el historial entero", () => {
    const cache = { hash: "h1", matches: [b, a] };
    expect(applyMatchesDelta(res("same", null), cache)).toBe(cache.matches);
    expect(applyMatchesDelta(res("same", null), null)).toBeNull();
    expect(applyMatchesDelta(res("append", [b]), null)).toBeNull();
  });

  it("append suma las nuevas en el orden del servidor", () => {
    const out = applyMatchesDelta(res("append", [b, late]), {
      hash: "h1",
      matches: [a],
    });
    // played_at desc: b (17/12), a (16/12), late (jugada el 15/12, registrada después).
    expect(out?.map((m) => m.id)).toEqual(["b", "a", "c"]);
  });

  it("la más reciente se elige por created_at, no por played_at", () => {
    expect(newestCreatedAt([a, b, late])).toBe(late.created_at);
    expect(newestCreatedAt([])).toBeNull();
  });
});

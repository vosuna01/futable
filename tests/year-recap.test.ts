import { describe, expect, it } from "vitest";
import type { Match, Player, Season, Team } from "../src/domain/types";
import { recapYearFor, yearRecap } from "../src/domain/year-recap";

const player = (id: string): Player => ({
  id,
  league_id: "l",
  name: id.toUpperCase(),
  avatar_url: null,
  active: true,
});
const players = ["a", "b", "c", "d", "e"].map(player);
let n = 0;
/** red = [def, del], blue = [def, del]; red_score–blue_score. */
function match(
  when: string,
  red: [string, string],
  blue: [string, string],
  [r, b]: [number, number],
  scorers: Record<string, number> = {},
  status: Match["status"] = "valid",
): Match {
  const winner: Team = r > b ? "red" : "blue";
  return {
    id: `m${++n}`,
    league_id: "l",
    season_id: "s",
    red_score: r,
    blue_score: b,
    winner,
    played_at: when,
    created_at: when,
    created_by: "u",
    status,
    operation_id: `o${n}`,
    revision: 1,
    participants: [
      { player_id: red[0], team: "red", position: "defender" },
      { player_id: red[1], team: "red", position: "forward" },
      { player_id: blue[0], team: "blue", position: "defender" },
      { player_id: blue[1], team: "blue", position: "forward" },
    ],
    scorers: Object.entries(scorers).map(([player_id, goals]) => ({
      player_id,
      goals,
    })),
  };
}

const matches = [
  // Año anterior y anulada: no cuentan.
  match("2025-12-31T12:00:00Z", ["a", "b"], ["c", "d"], [3, 0]),
  match("2026-03-01T12:00:00Z", ["a", "b"], ["c", "d"], [3, 0], {}, "void"),
  // a+b ganan 3 seguidas (dos zapateros dados), luego c+d les ganan dos.
  match("2026-05-04T11:00:00Z", ["a", "b"], ["c", "d"], [3, 0], { a: 2, b: 1 }),
  match("2026-05-04T11:20:00Z", ["a", "b"], ["c", "d"], [3, 1], { a: 3, c: 1 }),
  match("2026-05-04T11:40:00Z", ["b", "a"], ["c", "d"], [3, 0], { b: 3 }),
  match("2026-06-10T11:00:00Z", ["a", "b"], ["c", "d"], [0, 3], { d: 3 }),
  match("2026-06-11T11:00:00Z", ["a", "e"], ["c", "d"], [2, 3], { a: 2, d: 3 }),
  // 22:30 UTC del 31/12 son las 23:30 en Madrid: aún cuenta en 2026.
  match("2026-12-31T22:30:00Z", ["c", "d"], ["a", "b"], [3, 2]),
];
const seasons: Season[] = [
  {
    id: "cup",
    league_id: "l",
    name: "Copa",
    starts_at: "2026-05-04",
    ends_at: "2026-05-04",
    status: "closed",
    final_results: null,
    minimum: 0,
    prior_wins: 0,
    prior_games: 0,
    pair_minimum: 0,
    target: 3,
    competition_kind: "cup",
    cup_result: {
      winner: "red",
      players: ["a", "b"],
      match_id: matches[4].id,
      wins: { red: 1, blue: 0 },
    },
  },
];

describe("resumen del año", () => {
  const recap = yearRecap({ players, matches, seasons }, "a", 2026)!;

  it("cuenta solo partidas válidas del año en hora de Madrid", () => {
    expect(recap.games).toBe(6);
    expect(recap.wins).toBe(3);
    expect(recap.winRate).toBeCloseTo(0.5);
    expect(recap.league.games).toBe(6);
    expect(recap.league.players).toBe(5);
  });

  it("saca goles, puestos, racha, día fuerte y zapateros", () => {
    expect(recap.goals).toBe(7);
    expect(recap.bestMatchGoals).toBe(3);
    expect(recap.positions.defender).toEqual({ games: 5, wins: 2 });
    expect(recap.positions.forward).toEqual({ games: 1, wins: 1 });
    expect(recap.bestStreak).toBe(3);
    expect(recap.busiestDay).toEqual({ day: "2026-05-04", games: 3 });
    expect(recap.zapaterosGiven).toBe(2);
    expect(recap.zapaterosTaken).toBe(1);
    expect(recap.cups).toBe(1);
  });

  it("elige pareja ideal y némesis con un mínimo de partidas", () => {
    expect(recap.partner).toMatchObject({ games: 5, wins: 3 });
    expect(recap.partner!.player.id).toBe("b");
    // c y d te han ganado 3 veces cada uno: se queda el primero.
    expect(recap.nemesis).toMatchObject({ games: 6, wins: 3 });
    expect(recap.nemesis!.player.id).toBe("c");
  });

  it("premia a la liga: más activo, goleador y zapateros", () => {
    expect(recap.league.mostActive).toMatchObject({ count: 6 });
    expect(recap.league.mostActive!.player.id).toBe("a");
    expect(recap.league.topScorer!.player.id).toBe("a");
    expect(recap.league.zapateroKing).toMatchObject({ count: 2 });
    expect(recap.league.zapateroVictim).toMatchObject({ count: 2 });
    expect(recap.league.zapateroVictim!.player.id).toBe("c");
  });

  it("no hay resumen para quien no jugó ese año", () => {
    expect(yearRecap({ players, matches, seasons }, "e", 2025)).toBeNull();
  });

  it("solo se enseña del 23 de diciembre al 15 de enero", () => {
    expect(recapYearFor(new Date("2026-12-22T22:59:00Z"))).toBeNull();
    expect(recapYearFor(new Date("2026-12-22T23:00:00Z"))).toBe(2026);
    expect(recapYearFor(new Date("2027-01-15T12:00:00Z"))).toBe(2026);
    expect(recapYearFor(new Date("2027-01-16T12:00:00Z"))).toBeNull();
  });
});

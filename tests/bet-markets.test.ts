import { describe, it, expect } from "vitest";
import {
  canStake,
  combinedOdds,
  commonScores,
  MAX_ODDS,
  MIN_ODDS,
  scoreOdds,
  scorerOdds,
  selectionWon,
  ticketReturn,
  ticketWon,
  type Selection,
} from "../src/domain/bet-markets";
import type { Match } from "../src/domain/types";
import { spinsOpen } from "../src/domain/coins";

let counter = 0;
const match = (blue: number, red: number, over: Partial<Match> = {}): Match => {
  counter += 1;
  return {
    id: `m${counter}`,
    league_id: "l",
    season_id: "s1",
    blue_score: blue,
    red_score: red,
    winner: blue > red ? "blue" : "red",
    played_at: `2026-11-${String((counter % 28) + 1).padStart(2, "0")}T10:00:00Z`,
    created_at: "2026-11-01T10:00:00Z",
    created_by: "u",
    status: "valid",
    operation_id: `o${counter}`,
    revision: 1,
    participants: [
      { player_id: "p1", team: "blue", position: "defender" },
      { player_id: "p2", team: "blue", position: "forward" },
      { player_id: "p3", team: "red", position: "defender" },
      { player_id: "p4", team: "red", position: "forward" },
    ],
    ...over,
  };
};

describe("Cuotas de marcador exacto", () => {
  // Diez partidas: siete acabaron 3-0 y tres 3-2.
  const history = [
    ...Array.from({ length: 7 }, () => match(3, 0)),
    ...Array.from({ length: 3 }, () => match(3, 2)),
  ];

  it("el marcador más repetido paga menos que el raro", () => {
    const comun = scoreOdds(history, { win: 3, lose: 0 }, 0.5);
    const raro = scoreOdds(history, { win: 3, lose: 2 }, 0.5);
    expect(comun).toBeLessThan(raro);
    expect(comun).toBeGreaterThanOrEqual(MIN_ODDS);
  });

  it("un marcador que nunca se ha dado paga, pero no infinito", () => {
    const nunca = scoreOdds(history, { win: 9, lose: 1 }, 0.5);
    expect(nunca).toBeGreaterThan(scoreOdds(history, { win: 3, lose: 2 }, 0.5));
    expect(nunca).toBeLessThanOrEqual(MAX_ODDS);
  });

  it("cuanto menos probable es el equipo, más paga su marcador", () => {
    const favorito = scoreOdds(history, { win: 3, lose: 0 }, 0.7);
    const tapado = scoreOdds(history, { win: 3, lose: 0 }, 0.3);
    expect(tapado).toBeGreaterThan(favorito);
  });

  it("el ganador no puede marcar menos goles", () => {
    expect(() => scoreOdds(history, { win: 1, lose: 3 }, 0.5)).toThrow(
      /más goles/,
    );
  });

  it("propone los marcadores del objetivo y los más vistos", () => {
    const propuestos = commonScores(history, 3);
    expect(propuestos[0]).toEqual({ win: 3, lose: 0 });
    expect(propuestos.every((s) => s.win > s.lose)).toBe(true);
    expect(new Set(propuestos.map((s) => `${s.win}-${s.lose}`)).size).toBe(
      propuestos.length,
    );
  });
});

describe("Cuotas de goleador", () => {
  const conGoles = (goals: number) =>
    match(3, 1, { scorers: [{ player_id: "p1", goals }] });
  it("quien marca siempre paga menos que quien no marca nunca", () => {
    const history = Array.from({ length: 8 }, () => conGoles(2));
    const fiable = scorerOdds(history, "p1", 1);
    const dudoso = scorerOdds(history, "p3", 1);
    expect(fiable).toBeLessThan(dudoso);
    expect(fiable).toBeGreaterThanOrEqual(MIN_ODDS);
  });

  it("pedir más goles siempre paga más", () => {
    const history = Array.from({ length: 8 }, () => conGoles(2));
    expect(scorerOdds(history, "p1", 2)).toBeLessThanOrEqual(
      scorerOdds(history, "p1", 3),
    );
    expect(() => scorerOdds(history, "p1", 0)).toThrow(/al menos|mínima/i);
  });

  it("sin historial de goleadores da una cuota razonable", () => {
    expect(scorerOdds([], "p1", 1)).toBeGreaterThan(MIN_ODDS);
    expect(scorerOdds([], "p1", 1)).toBeLessThanOrEqual(MAX_ODDS);
  });
});

describe("Boletos y combinadas", () => {
  it("la combinada multiplica las cuotas", () => {
    expect(combinedOdds([2, 3])).toBe(6);
    expect(combinedOdds([1.5, 1.5, 2])).toBeCloseTo(4.5, 2);
    expect(combinedOdds([30, 30])).toBe(MAX_ODDS);
    expect(() => combinedOdds([])).toThrow(/selecciones/);
  });

  it("el premio se redondea hacia abajo, en coins enteros", () => {
    expect(ticketReturn(10, 2.5)).toBe(25);
    expect(ticketReturn(3, 1.33)).toBe(3);
  });

  it("el tope de 25 coins es por partida, no por boleto", () => {
    expect(canStake([], 25, 25)).toBeNull();
    expect(canStake([{ stake: 10 }], 15, 25)).toBeNull();
    expect(canStake([{ stake: 10 }], 16, 25)).toMatch(/25 coins por partida/);
    expect(canStake([], 0, 25)).toMatch(/entero/);
    expect(canStake([], 2.5, 25)).toMatch(/entero/);
  });
});

describe("Resolución de un boleto", () => {
  const jugada = match(3, 1, {
    scorers: [
      { player_id: "p1", goals: 2 },
      { player_id: "p3", goals: 1 },
    ],
  });
  const winner: Selection = { kind: "winner", team: "blue" };
  const score: Selection = {
    kind: "score",
    team: "blue",
    score: { win: 3, lose: 1 },
  };
  const scorer: Selection = { kind: "scorer", player_id: "p1", line: 2 };

  it("acierta cada tipo por separado", () => {
    expect(selectionWon(winner, jugada)).toBe(true);
    expect(selectionWon({ kind: "winner", team: "red" }, jugada)).toBe(false);
    expect(selectionWon(score, jugada)).toBe(true);
    expect(selectionWon({ ...score, score: { win: 3, lose: 0 } }, jugada)).toBe(
      false,
    );
    // El marcador exacto exige además que gane el equipo elegido.
    expect(selectionWon({ ...score, team: "red" }, jugada)).toBe(false);
    expect(selectionWon(scorer, jugada)).toBe(true);
    expect(selectionWon({ ...scorer, line: 3 }, jugada)).toBe(false);
  });

  it("la combinada solo gana si aciertan todas", () => {
    expect(ticketWon([winner, score, scorer], jugada)).toBe(true);
    expect(ticketWon([winner, { ...scorer, line: 3 }], jugada)).toBe(false);
    expect(ticketWon([], jugada)).toBe(false);
  });

  it("una partida sin marcador no resuelve el marcador exacto", () => {
    const sinMarcador = match(0, 0, {
      blue_score: null,
      red_score: null,
      winner: "blue",
    });
    expect(selectionWon(score, sinMarcador)).toBe(false);
    expect(selectionWon(winner, sinMarcador)).toBe(true);
  });
});

describe("La ruleta solo abre en días laborables", () => {
  // Mediodía UTC: el mismo día en Madrid tanto en invierno como en verano.
  const dia = (iso: string) => new Date(`${iso}T12:00:00Z`);
  it("gira de lunes a viernes", () => {
    for (const d of [
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
    ])
      expect(spinsOpen(dia(d))).toBe(true);
  });
  it("el fin de semana descansa", () => {
    expect(spinsOpen(dia("2026-12-05"))).toBe(false);
    expect(spinsOpen(dia("2026-12-06"))).toBe(false);
  });
  it("se mide con el reloj de Madrid, no con el del navegador", () => {
    // Domingo 23:30 en Madrid es lunes 22:30 UTC solo en verano; en invierno,
    // las 22:30 UTC del domingo siguen siendo domingo allí.
    expect(spinsOpen(new Date("2026-12-06T22:30:00Z"))).toBe(false);
    expect(spinsOpen(new Date("2026-12-06T23:30:00Z"))).toBe(true);
  });
});

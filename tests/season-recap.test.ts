import { expect, it } from "vitest";
import { createDemo } from "../src/demo/data";
import { mmrStandings } from "../src/domain/mmr-standings";
import { competitionMmr } from "../src/domain/competitions";
import {
  awardFact,
  closingSummary,
  fullyCredited,
  seasonHighlights,
  seasonTotals,
} from "../src/domain/season-recap";
import type { Match } from "../src/domain/types";

const data = createDemo();
const season = { ...data.seasons[0], rating_epoch: "e", minimum_days: 3 };
const [a, b, c, d] = data.players;
const base: Match = {
  ...data.matches[0],
  winner: "red",
  red_score: 3,
  blue_score: 0,
  goal_target: 3,
  participants: [
    { player_id: a.id, team: "red", position: "defender" },
    { player_id: b.id, team: "red", position: "forward" },
    { player_id: c.id, team: "blue", position: "defender" },
    { player_id: d.id, team: "blue", position: "forward" },
  ],
  scorers: [
    { player_id: b.id, goals: 2 },
    { player_id: a.id, goals: 1 },
  ],
};
const matches: Match[] = [
  { ...base, id: "1" },
  { ...base, id: "2", scorers: [{ player_id: b.id, goals: 3 }] },
  // Falta el autor de un gol: no cuenta para la Bota.
  { ...base, id: "3", scorers: [{ player_id: b.id, goals: 2 }] },
];
const standings = mmrStandings(
  competitionMmr({ ...data, seasons: [season], matches }, season),
  data.players,
);
const fact = (title: string, ids: string[]) =>
  awardFact(title, ids, data.players, matches, season, standings);

it("explica cada premio con sus cifras", () => {
  expect(fact("Bota de Oro", [b.id])).toEqual({
    value: "2,50",
    label: "GOLES POR PARTIDO",
    detail: "5 goles en 2 partidas",
  });
  expect(fact("Guante de Oro", [a.id])).toMatchObject({
    value: "0,00",
    detail: "0 goles encajados en 3 partidas en defensa",
  });
  expect(fact("Mejor pareja", [b.id, a.id])).toMatchObject({
    value: "100 %",
    detail: "3 de 3 ganadas",
  });
  expect(fact("Campeón de liga", [a.id])?.label).toBe("MMR FINAL");
  expect(fact("Ludópata", [a.id])).toBeNull();
});
it("resume la temporada y no inventa datos sin partidas", () => {
  expect(seasonTotals(matches)).toEqual({
    matches: 3,
    goals: 9,
    players: 4,
    days: 1,
  });
  expect(seasonHighlights(data.players, matches).map((h) => h.key)).toEqual([
    "active",
    "streak",
    "day",
    "pair",
    "zero",
    "wild",
  ]);
  expect(seasonHighlights(data.players, [])).toEqual([]);
  expect(matches.map(fullyCredited)).toEqual([true, true, false]);
  expect(
    closingSummary("T2", [
      { title: "Campeón de liga", players: [{ name: "Ana" }] },
    ]),
  ).toBe("FutABLE · T2\n🏆 Campeón de liga: Ana");
});

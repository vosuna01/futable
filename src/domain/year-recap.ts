import type { Match, Player, Position, Season, Team } from "./types";

/**
 * «Tu año en FutABLE»: resumen personal y de la liga de un año natural,
 * calculado en el cliente a partir de las partidas válidas (la fuente de
 * verdad). Las fechas cuentan en hora de Madrid.
 */

const madridDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Madrid",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
/** `AAAA-MM-DD` del día de juego en Madrid. */
export const playedDay = (iso: string) => madridDay.format(new Date(iso));

/** Mínimo de partidas juntos (o contra alguien) para pareja ideal y némesis. */
export const RECAP_MIN_TOGETHER = 3;

/**
 * Año cuyo resumen toca enseñar, o null fuera de la ventana: del 23 de
 * diciembre (cierre de la liga de mediodía) al 15 de enero del año siguiente.
 */
export function recapYearFor(now: Date): number | null {
  const [y, m, d] = playedDay(now.toISOString()).split("-").map(Number);
  if (m === 12 && d >= 23) return y;
  if (m === 1 && d <= 15) return y - 1;
  return null;
}

export interface PlayerCount {
  player: Player;
  count: number;
}
export interface Together {
  player: Player;
  games: number;
  wins: number;
}
export interface YearRecap {
  year: number;
  player: Player;
  games: number;
  wins: number;
  winRate: number;
  goals: number;
  /** Más goles propios en una sola partida. */
  bestMatchGoals: number;
  positions: Record<Position, { games: number; wins: number }>;
  partner: Together | null;
  /** Rival que más veces te ha ganado (wins = sus victorias contra ti). */
  nemesis: Together | null;
  bestStreak: number;
  busiestDay: { day: string; games: number } | null;
  /** Zapateros: victorias dejando al rival a cero, y derrotas sin marcar. */
  zapaterosGiven: number;
  zapaterosTaken: number;
  cups: number;
  league: {
    games: number;
    goals: number;
    players: number;
    mostActive: PlayerCount | null;
    topScorer: PlayerCount | null;
    zapateroKing: PlayerCount | null;
    zapateroVictim: PlayerCount | null;
  };
}

const other = (t: Team): Team => (t === "red" ? "blue" : "red");
const score = (m: Match, t: Team) => (t === "red" ? m.red_score : m.blue_score);
/** El equipo `loser` de `m` acabó a cero (solo con marcador conocido). */
const shutout = (m: Match, loser: Team) =>
  score(m, loser) === 0 && (score(m, other(loser)) ?? 0) > 0;

function top(
  counts: Map<string, number>,
  players: Map<string, Player>,
): PlayerCount | null {
  let best: PlayerCount | null = null;
  for (const [id, count] of counts) {
    const player = players.get(id);
    if (!player || count <= 0) continue;
    if (
      !best ||
      count > best.count ||
      (count === best.count &&
        player.name.localeCompare(best.player.name, "es") < 0)
    )
      best = { player, count };
  }
  return best;
}
const bump = (map: Map<string, number>, id: string, by = 1) =>
  map.set(id, (map.get(id) ?? 0) + by);

/** Partidas válidas jugadas en `year`, en orden cronológico. */
export function yearMatches(matches: Match[], year: number) {
  const prefix = `${year}-`;
  return matches
    .filter(
      (m) => m.status === "valid" && playedDay(m.played_at).startsWith(prefix),
    )
    .sort((a, b) => a.played_at.localeCompare(b.played_at));
}

export function yearRecap(
  data: { players: Player[]; matches: Match[]; seasons: Season[] },
  playerId: string,
  year: number,
): YearRecap | null {
  const players = new Map(data.players.map((p) => [p.id, p]));
  const me = players.get(playerId);
  if (!me) return null;
  const all = yearMatches(data.matches, year);

  // La liga entera.
  const played = new Map<string, number>(),
    scored = new Map<string, number>(),
    given = new Map<string, number>(),
    taken = new Map<string, number>();
  let leagueGoals = 0;
  for (const m of all) {
    leagueGoals += (m.red_score ?? 0) + (m.blue_score ?? 0);
    for (const p of m.participants) {
      bump(played, p.player_id);
      if (p.team === m.winner && shutout(m, other(p.team)))
        bump(given, p.player_id);
      if (p.team !== m.winner && shutout(m, p.team)) bump(taken, p.player_id);
    }
    for (const s of m.scorers ?? []) bump(scored, s.player_id, s.goals);
  }

  // Lo tuyo.
  const mine = all.filter((m) =>
    m.participants.some((p) => p.player_id === playerId),
  );
  if (!mine.length) return null;
  const positions: YearRecap["positions"] = {
    defender: { games: 0, wins: 0 },
    forward: { games: 0, wins: 0 },
  };
  const mates = new Map<string, { games: number; wins: number }>(),
    rivals = new Map<string, { games: number; wins: number }>(),
    days = new Map<string, number>();
  let wins = 0,
    streak = 0,
    bestStreak = 0,
    bestMatchGoals = 0,
    zapaterosGiven = 0,
    zapaterosTaken = 0;
  for (const m of mine) {
    const self = m.participants.find((p) => p.player_id === playerId)!;
    const won = self.team === m.winner;
    if (won) wins++;
    streak = won ? streak + 1 : 0;
    bestStreak = Math.max(bestStreak, streak);
    positions[self.position].games++;
    if (won) positions[self.position].wins++;
    if (won && shutout(m, other(self.team))) zapaterosGiven++;
    if (!won && shutout(m, self.team)) zapaterosTaken++;
    bestMatchGoals = Math.max(
      bestMatchGoals,
      m.scorers?.find((s) => s.player_id === playerId)?.goals ?? 0,
    );
    bump(days, playedDay(m.played_at));
    for (const p of m.participants) {
      if (p.player_id === playerId) continue;
      const book = p.team === self.team ? mates : rivals;
      const row = book.get(p.player_id) ?? { games: 0, wins: 0 };
      row.games++;
      // Para compañeros cuentan vuestras victorias; para rivales, las suyas.
      if (p.team === m.winner) row.wins++;
      book.set(p.player_id, row);
    }
  }
  const pick = (book: typeof mates): Together | null => {
    let best: Together | null = null;
    for (const [id, row] of book) {
      const player = players.get(id);
      if (!player || row.games < RECAP_MIN_TOGETHER || !row.wins) continue;
      if (
        !best ||
        row.wins > best.wins ||
        (row.wins === best.wins &&
          row.wins / row.games > best.wins / best.games)
      )
        best = { player, ...row };
    }
    return best;
  };
  let busiestDay: YearRecap["busiestDay"] = null;
  for (const [day, games] of days)
    if (!busiestDay || games > busiestDay.games) busiestDay = { day, games };

  const prefix = `${year}-`;
  const cups = data.seasons.filter((s) => {
    const r = s.cup_result;
    if (!r || !r.players.includes(playerId)) return false;
    const final = data.matches.find((m) => m.id === r.match_id);
    return playedDay(final?.played_at ?? s.starts_at).startsWith(prefix);
  }).length;

  return {
    year,
    player: me,
    games: mine.length,
    wins,
    winRate: wins / mine.length,
    goals: scored.get(playerId) ?? 0,
    bestMatchGoals,
    positions,
    partner: pick(mates),
    nemesis: pick(rivals),
    bestStreak,
    busiestDay,
    zapaterosGiven,
    zapaterosTaken,
    cups,
    league: {
      games: all.length,
      goals: leagueGoals,
      players: played.size,
      mostActive: top(played, players),
      topScorer: top(scored, players),
      zapateroKing: top(given, players),
      zapateroVictim: top(taken, players),
    },
  };
}

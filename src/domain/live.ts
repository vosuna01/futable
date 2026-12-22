import type { Participant, Player, Position, Team } from "./types";

/** A player standing on the court, with the wait they had served before entering. */
export interface Slot {
  id: string;
  waited: number;
}
/** A player waiting, stamped with the round in which the wait started. */
export interface Waiting {
  id: string;
  since: number;
  /** Post already agreed for when they step in (migration 008). */
  post?: Position;
}
/** One goal of the running match; `player` is null when only the team is known. */
export interface Goal {
  team: Team;
  player: string | null;
}
export interface Side {
  defender: Slot;
  forward: Slot;
}
export interface LiveState {
  cup_final?: boolean;
  series_id?: string;
  round: number;
  court: { blue: Side; red: Side } | null;
  /** Goals of the match being played; everyone watching sees the same board. */
  goals: Record<Team, number>;
  /**
   * Goals in the order they went in, so a scorer can be credited and the last
   * one taken back. Absent before migration 008; `goals` stays the board.
   */
  goal_log?: Goal[];
  /** Goals to win chosen for this session (migration 010); else the season's. */
  target?: number;
  /** Matches each player has played this session, kept across leaving the queue. */
  played: Record<string, number>;
  queue: Waiting[];
  /** Best-of series in play (migration 017): the same four until a pair wins it. */
  series?: Series;
  /** The series that just ended, for the screens; cleared by the next start. */
  last_series?: SeriesResult;
}
/** «Al mejor de N»: games won by each pair so far. */
export interface Series {
  best_of: number;
  wins: Record<Team, number>;
}
export interface SeriesResult extends Series {
  winner: Team;
  court: { blue: Side; red: Side };
  round: number;
}
/** Series lengths the server accepts. */
export const SERIES_LENGTHS = [3, 5, 7] as const;
/** Games needed to win a best-of-N series. */
export const seriesToWin = (bestOf: number) => Math.floor(bestOf / 2) + 1;
/** True when this result would win the series in play. */
export function winsSeries(state: LiveState, winner: Team) {
  return (
    !!state.series &&
    state.series.wins[winner] + 1 >= seriesToWin(state.series.best_of)
  );
}
export interface LiveSession {
  context_version?: number;
  id: string;
  league_id: string;
  season_id: string;
  owner_id: string;
  status: "active" | "closed";
  state: LiveState;
  revision: number;
  last_match: string | null;
  last_before: LiveState | null;
  /** Momento en que se abrió; acota las partidas de la sesión. */
  created_at?: string;
  /** Último cambio; al cerrarla, el final de la sesión. */
  updated_at?: string;
}
export type Lineup = Record<Team, { defender: string; forward: string }>;

export const emptyState = (): LiveState => ({
  round: 0,
  court: null,
  goals: { blue: 0, red: 0 },
  played: {},
  queue: [],
});
export const noGoals = (): Record<Team, number> => ({ blue: 0, red: 0 });
export const playedBy = (state: LiveState, id: string) =>
  state.played?.[id] ?? 0;
/**
 * Whoever has not played yet waits in front of whoever has, however late they
 * signed up. Inside each group the order they arrived in is kept, so the wait
 * of the losers is still settled by `loserOrder`.
 */
export function prioritise(
  queue: Waiting[],
  played: Record<string, number>,
): Waiting[] {
  return [
    ...queue.filter((w) => !(played[w.id] ?? 0)),
    ...queue.filter((w) => played[w.id] ?? 0),
  ];
}
/**
 * The goal log of a running match. A session written before migration 008 only
 * has the board, so its goals are rebuilt without a scorer.
 */
export function goalLog(state: LiveState): Goal[] {
  if (Array.isArray(state.goal_log)) return state.goal_log;
  return [
    ...Array.from({ length: state.goals.blue ?? 0 }, () => ({
      team: "blue" as const,
      player: null,
    })),
    ...Array.from({ length: state.goals.red ?? 0 }, () => ({
      team: "red" as const,
      player: null,
    })),
  ];
}
/** Goals of each player in the running match. */
export function goalsBy(state: LiveState): Record<string, number> {
  const tally: Record<string, number> = {};
  for (const goal of goalLog(state))
    if (goal.player) tally[goal.player] = (tally[goal.player] ?? 0) + 1;
  return tally;
}
/**
 * Adds or cancels goals, keeping the board inside what a match can hold. With a
 * player the goal is credited to them, who must be on that team; taking one
 * back removes that player's last goal, or the team's last one without player.
 */
export function scoreGoal(
  state: LiveState,
  team: Team,
  delta: number,
  player?: string | null,
): LiveState {
  if (!state.court) throw new Error("No hay ninguna partida en juego.");
  const side = state.court[team];
  if (player && side.defender.id !== player && side.forward.id !== player)
    throw new Error("Ese jugador no está en ese equipo.");
  const log = [...goalLog(state)];
  const count = () => log.filter((g) => g.team === team).length;
  for (let i = 0; i < delta && count() < 99; i++)
    log.push({ team, player: player || null });
  for (let i = 0; i < -delta; i++) {
    let at = log.length - 1;
    while (
      at >= 0 &&
      !(log[at].team === team && (!player || log[at].player === player))
    )
      at--;
    if (at < 0) {
      if (player) throw new Error("Ese jugador no tiene goles que quitar.");
      break;
    }
    log.splice(at, 1);
  }
  return {
    ...state,
    goal_log: log,
    goals: { ...state.goals, [team]: count() },
  };
}
/**
 * Who of two players stepping in together defends. The first in the queue
 * keeps the post they asked for; otherwise the second's choice is respected;
 * with nothing agreed, the first defends and the second attacks.
 */
export function entryPosts<T extends { post?: Position }>(
  first: T,
  second: T,
): { defender: T; forward: T } {
  const swap =
    first.post === "forward" || (!first.post && second.post === "defender");
  return swap
    ? { defender: second, forward: first }
    : { defender: first, forward: second };
}
/** Agrees, or clears, the post a waiting player takes when they step in. */
export function setPost(
  state: LiveState,
  id: string,
  post: Position | null,
): LiveState {
  if (!state.queue.some((w) => w.id === id))
    throw new Error("Esa persona no está esperando en la cola.");
  return {
    ...state,
    queue: state.queue.map((w) => {
      if (w.id !== id) return w;
      const { post: _old, ...rest } = w;
      return post ? { ...rest, post } : rest;
    }),
  };
}
/**
 * The queue read two by two, as the pairs that will step in. With an odd queue
 * the last one waits for a loser of the next match to complete the pair.
 */
export function queuePairs(
  queue: Waiting[],
): { defender: Waiting | null; forward: Waiting | null }[] {
  const pairs: { defender: Waiting | null; forward: Waiting | null }[] = [];
  for (let i = 0; i < queue.length; i += 2) {
    const [first, second] = [queue[i], queue[i + 1]];
    if (second) pairs.push(entryPosts(first, second));
    else if (first.post === "forward")
      pairs.push({ defender: null, forward: first });
    else pairs.push({ defender: first, forward: null });
  }
  return pairs;
}
/**
 * The opening lineup the queue proposes: the first four waiting are split into
 * two random pairs, each on a random side. Within a pair the posts they agreed
 * while waiting still apply. `random` returning 0 keeps arrival order
 * (first + second for Madrid, third + fourth for Barça).
 */
export function proposedLineup(
  queue: Waiting[],
  random: () => number = Math.random,
): Lineup {
  const four = queue.slice(0, 4);
  // The first player's partner is any of the other three, with equal odds.
  const partner = 1 + Math.min(2, Math.floor(random() * 3));
  const pairA = [four[0], four[partner]];
  const pairB = four.filter((_, i) => i !== 0 && i !== partner);
  const [first, second] = random() < 0.5 ? [pairA, pairB] : [pairB, pairA];
  const red = entryPosts(first[0], first[1]);
  const blue = entryPosts(second[0], second[1]);
  return {
    red: { defender: red.defender.id, forward: red.forward.id },
    blue: { defender: blue.defender.id, forward: blue.forward.id },
  };
}
/**
 * The running board becomes the match score. A board still at 0-0 saves the win
 * without a score, which the database has allowed since migration 005.
 */
export function boardScore(
  state: LiveState,
  winner: Team,
): { blue: number | null; red: number | null } {
  const { blue, red } = state.goals;
  if (!blue && !red) return { blue: null, red: null };
  if (blue === red)
    throw new Error("El marcador está empatado. Ajusta los goles.");
  if ((blue > red ? "blue" : "red") !== winner)
    throw new Error(
      "El marcador no coincide con el ganador. Ajusta los goles.",
    );
  return { blue, red };
}
export const sides = ["blue", "red"] as const;
export const posts = ["defender", "forward"] as const;

export function courtIds(state: LiveState): string[] {
  if (!state.court) return [];
  return sides.flatMap((team) => posts.map((p) => state.court![team][p].id));
}
export function stateIds(state: LiveState): string[] {
  return [...courtIds(state), ...state.queue.map((w) => w.id)];
}
export function isSignedUp(state: LiveState, playerId: string): boolean {
  return stateIds(state).includes(playerId);
}
export function liveError(state: LiveState, players: Player[]): string | null {
  const ids = stateIds(state);
  if (new Set(ids).size !== ids.length)
    return "Un jugador no puede estar dos veces en la sesión.";
  if (ids.some((id) => !players.some((p) => p.id === id && p.active)))
    return "Hay alguien fichado que ya no está activo en la liga.";
  return null;
}
/**
 * Both losers leave together, so their order in the queue has to be decided.
 * Whoever has played fewer matches today goes first; with the same number,
 * whoever had waited longer before stepping onto the court; only when that is
 * equal too — every player's first round, for instance — a coin decides.
 * Same rule as the server (migration 20261222120000).
 */
export function loserOrder(
  a: Slot,
  b: Slot,
  coin: number,
  played: Record<string, number> = {},
): [Slot, Slot] {
  const pa = played[a.id] ?? 0,
    pb = played[b.id] ?? 0;
  if (pa !== pb) return pa < pb ? [a, b] : [b, a];
  if (a.waited !== b.waited) return a.waited > b.waited ? [a, b] : [b, a];
  return coin < 0.5 ? [a, b] : [b, a];
}
/** Goals to win in this session: the one chosen on the tablet, else the season's. */
export const goalsToWin = (state: LiveState, seasonTarget: number) =>
  state.target ?? seasonTarget;
/** Chooses how many goals win a match for the rest of the session. */
export function setTarget(state: LiveState, goals: number): LiveState {
  if (!Number.isInteger(goals) || goals < 1 || goals > 99)
    throw new Error("Goles para ganar inválidos.");
  return { ...state, target: goals };
}
/**
 * Losers to the back of the queue, then the first two waiting step in. With an
 * empty queue the same pair returns; with an odd queue one loser re-enters at
 * once and the other waits, which is exactly what the order above settles.
 */
export function rotate(
  state: LiveState,
  winner: Team,
  coin: number,
): LiveState {
  if (!state.court) throw new Error("No hay ninguna partida en juego.");
  const loser: Team = winner === "blue" ? "red" : "blue";
  const round = state.round + 1;
  const [first, second] = loserOrder(
    state.court[loser].defender,
    state.court[loser].forward,
    coin,
    state.played,
  );
  // The four who just played add a match, which drops them behind anyone
  // still waiting for their first one.
  const played = { ...state.played };
  for (const id of courtIds(state)) played[id] = (played[id] ?? 0) + 1;
  const queue = prioritise(
    [
      ...state.queue,
      { id: first.id, since: round },
      { id: second.id, since: round },
    ],
    played,
  );
  // The two stepping in take the posts they had agreed while waiting.
  const { defender: enterDefender, forward: enterForward } = entryPosts(
    queue[0],
    queue[1],
  );
  return {
    // Keeps session-wide settings such as the goals to win, as the server does.
    ...state,
    round,
    goals: noGoals(),
    goal_log: [],
    played,
    court: {
      ...state.court,
      [loser]: {
        defender: { id: enterDefender.id, waited: round - enterDefender.since },
        forward: { id: enterForward.id, waited: round - enterForward.since },
      },
    },
    queue: queue.slice(2),
  };
}
/**
 * Builds the opening court from four players already waiting in the queue.
 * With `bestOf` (3, 5 or 7) it opens a series: the same four play every game.
 */
export function startCourt(
  state: LiveState,
  lineup: Lineup,
  bestOf?: number,
): LiveState {
  if (
    bestOf !== undefined &&
    !(SERIES_LENGTHS as readonly number[]).includes(bestOf)
  )
    throw new Error("Serie inválida: al mejor de 3, 5 o 7");
  if (state.court) throw new Error("Ya hay una partida en juego.");
  const picked = sides.flatMap((team) => posts.map((p) => lineup[team][p]));
  if (picked.some((id) => !id) || new Set(picked).size !== 4)
    throw new Error(
      "Elige cuatro jugadores distintos para los cuatro puestos.",
    );
  const waitOf = (id: string) => {
    const entry = state.queue.find((w) => w.id === id);
    if (!entry) throw new Error("Los cuatro deben estar fichados en la cola.");
    return state.round - entry.since;
  };
  picked.forEach(waitOf);
  if (state.queue.slice(0, 4).some((w) => !picked.includes(w.id)))
    throw new Error("Deben jugar los cuatro primeros fichados en la cola.");
  const court = {
    blue: {
      defender: {
        id: lineup.blue.defender,
        waited: waitOf(lineup.blue.defender),
      },
      forward: { id: lineup.blue.forward, waited: waitOf(lineup.blue.forward) },
    },
    red: {
      defender: {
        id: lineup.red.defender,
        waited: waitOf(lineup.red.defender),
      },
      forward: { id: lineup.red.forward, waited: waitOf(lineup.red.forward) },
    },
  };
  // A new start always forgets the previous series, as the server does.
  const { series: _old, last_series: _shown, ...rest } = state;
  void _old;
  void _shown;
  return {
    ...rest,
    court,
    goals: noGoals(),
    goal_log: [],
    queue: state.queue.filter((w) => !picked.includes(w.id)),
    ...(bestOf ? { series: { best_of: bestOf, wins: noGoals() } } : {}),
  };
}

/**
 * Result of one game of a series (migration 017): the same four stay on, the
 * board resets and, once a pair reaches best_of/2+1 wins, the series ends and
 * the four go back to the queue with an empty court.
 */
export function seriesResult(state: LiveState, winner: Team): LiveState {
  if (!state.court || !state.series)
    throw new Error("No hay ninguna serie en juego.");
  const loser: Team = winner === "blue" ? "red" : "blue";
  const round = state.round + 1;
  const played = { ...state.played };
  for (const id of courtIds(state)) played[id] = (played[id] ?? 0) + 1;
  const wins = {
    ...state.series.wins,
    [winner]: state.series.wins[winner] + 1,
  };
  const base = { ...state, round, goals: noGoals(), goal_log: [], played };
  if (wins[winner] < seriesToWin(state.series.best_of))
    return { ...base, series: { ...state.series, wins } };
  const back = (team: Team) =>
    posts.map((post) => ({ id: state.court![team][post].id, since: round }));
  const { series: _done, ...rest } = base;
  void _done;
  return {
    ...rest,
    court: null,
    last_series: {
      best_of: state.series.best_of,
      wins,
      winner,
      court: state.court,
      round,
    },
    queue: prioritise(
      [...state.queue, ...back(winner), ...back(loser)],
      played,
    ),
  };
}
/** Swaps the two posts of one side; used right after a rotation. */
export function assignPosts(
  state: LiveState,
  team: Team,
  defender: string,
  forward: string,
): LiveState {
  if (!state.court) throw new Error("No hay ninguna partida en juego.");
  const side = state.court[team];
  const same = side.defender.id === defender && side.forward.id === forward;
  const swapped = side.defender.id === forward && side.forward.id === defender;
  if (!same && !swapped)
    throw new Error("Solo puedes repartir los puestos de ese equipo.");
  return {
    ...state,
    court: {
      ...state.court,
      [team]: same ? side : { defender: side.forward, forward: side.defender },
    },
  };
}
export function join(state: LiveState, ids: string[]): LiveState {
  const fresh = ids.filter((id) => id && !isSignedUp(state, id));
  if (!fresh.length) throw new Error("Esa persona ya está fichada.");
  return {
    ...state,
    queue: prioritise(
      [...state.queue, ...fresh.map((id) => ({ id, since: state.round }))],
      state.played,
    ),
  };
}
/** Replaces a side without recording a result; outgoing players rejoin the queue. */
export function replacePair(
  state: LiveState,
  team: Team,
  defender: string,
  forward: string,
): LiveState {
  if (!state.court) throw new Error("No hay ninguna partida en juego.");
  if (!defender || !forward || defender === forward)
    throw new Error("Elige dos jugadores distintos.");
  const side = state.court[team];
  const other = state.court[team === "red" ? "blue" : "red"];
  const picked = [defender, forward];
  if (picked.some((id) => id === other.defender.id || id === other.forward.id))
    throw new Error("No puedes elegir jugadores del equipo contrario.");
  const old = [side.defender, side.forward];
  if (old.every((slot) => picked.includes(slot.id)))
    return assignPosts(state, team, defender, forward);
  const slot = (id: string): Slot => {
    const retained = old.find((s) => s.id === id);
    if (retained) return retained;
    const waiting = state.queue.find((w) => w.id === id);
    return { id, waited: waiting ? state.round - waiting.since : 0 };
  };
  return {
    ...state,
    court: {
      ...state.court,
      [team]: { defender: slot(defender), forward: slot(forward) },
    },
    queue: prioritise(
      [
        ...state.queue.filter((w) => !picked.includes(w.id)),
        ...old
          .filter((s) => !picked.includes(s.id))
          .map((s) => ({ id: s.id, since: state.round })),
      ],
      state.played,
    ),
    goals: noGoals(),
    goal_log: [],
  };
}
export function leave(state: LiveState, id: string): LiveState {
  if (!state.queue.some((w) => w.id === id))
    throw new Error("Esa persona no está esperando en la cola.");
  return { ...state, queue: state.queue.filter((w) => w.id !== id) };
}
export function liveParticipants(state: LiveState): Participant[] {
  if (!state.court) return [];
  return sides.flatMap((team) =>
    posts.map((position) => ({
      player_id: state.court![team][position].id,
      team,
      position,
    })),
  );
}

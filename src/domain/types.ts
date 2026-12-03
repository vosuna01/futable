export type Position = "defender" | "forward";
export type Team = "blue" | "red";
/** `scoreboard` is the wall tablet's account: it runs the live court, nothing else. */
export type Role = "admin" | "player" | "scoreboard";
export interface Player {
  appearance?: import("./appearance").Appearance;
  account_id?: string | null;
  id: string;
  league_id: string;
  name: string;
  avatar_url: string | null;
  active: boolean;
}
export interface Rules {
  minimum_days?: number;
  rating_epoch?: string | null;
  minimum: number;
  prior_wins: number;
  prior_games: number;
  pair_minimum: number;
  target: number;
}
export interface Season extends Rules {
  competition_kind?: "league" | "cup";
  parent_season_id?: string | null;
  cup_result?: {
    winner: Team;
    players: string[];
    match_id: string;
    series_id?: string | null;
    wins: Record<Team, number>;
  } | null;
  id: string;
  league_id: string;
  name: string;
  starts_at: string;
  ends_at: string | null;
  status: "active" | "closed";
  final_results: unknown;
}
export interface Participant {
  player_id: string;
  team: Team;
  position: Position;
}
export interface Match {
  goal_target?: number | null;
  live_session_id?: string | null;
  series_id?: string | null;
  series_decider?: boolean;
  is_cup_final?: boolean;
  id: string;
  league_id: string;
  season_id: string;
  blue_score: number | null;
  red_score: number | null;
  winner: Team;
  played_at: string;
  created_at: string;
  created_by: string;
  status: "valid" | "void";
  operation_id: string;
  participants: Participant[];
  /** Credited scorers of a live match (migration 014); absent before. */
  scorers?: { player_id: string; goals: number }[];
  revision: number;
}
export interface MatchInput {
  operation_id: string;
  season_id: string;
  blue_score: number | null;
  red_score: number | null;
  winner?: Team;
  participants: Participant[];
  /** Demo only: the server stores live scorers itself. */
  scorers?: { player_id: string; goals: number }[];
}
export interface Membership {
  user_id: string;
  role: Role;
  active: boolean;
  display_name: string;
}
export interface Audit {
  id: string;
  action: string;
  created_at: string;
  actor_id: string;
  entity_id: string;
  before_data: unknown;
  after_data: unknown;
}
export interface Snapshot {
  appearances?: Record<string, import("./appearance").Appearance>;
  loadouts?: Record<string, string[]>;
  league: { id: string; name: string; competitions_enabled?: boolean };
  players: Player[];
  seasons: Season[];
  matches: Match[];
  memberships: Membership[];
  audit: Audit[];
  role: Role;
}
export interface Stats {
  player: Player;
  games: number;
  wins: number;
  losses: number;
  raw: number;
  /** Internal estimate for the forecast only; the standings use `raw`. */
  adjusted: number;
  /** Goals credited to the player in the counted matches. */
  goals: number;
  streak: number;
  bestStreak: number;
  qualified: boolean;
}
export const defaultRules: Rules = {
  minimum: 10,
  prior_wins: 10,
  prior_games: 20,
  pair_minimum: 10,
  target: 3,
};

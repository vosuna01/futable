import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveSession, LiveState, Lineup } from "../domain/live";
import {
  assignPosts,
  boardScore,
  emptyState,
  goalsBy,
  join,
  leave,
  liveParticipants,
  rotate,
  replacePair,
  scoreGoal,
  setPost,
  setTarget,
  seriesResult,
  startCourt,
} from "../domain/live";
import type { MatchInput, Position, Snapshot, Team } from "../domain/types";
import { supabase } from "./supabase";
import { useCoalesced } from "./coalesce-refresh";
import { lastDaySession } from "../domain/session-stats";

export interface LiveFields {
  is_final?: boolean;
  players?: string[];
  player?: string;
  lineup?: Lineup;
  winner?: Team;
  team?: Team;
  delta?: number;
  defender?: string;
  forward?: string;
  /** `prefer`: the post agreed for a waiting player, or null to clear it. */
  post?: Position | null;
  /** Pins a replacement editor to the state the user actually reviewed. */
  expected_revision?: number;
  /** `target`: goals to win for the rest of the session (migration 010). */
  goals?: number;
  /** `start`: play a best-of series with the same four (migration 017). */
  series?: { best_of: number };
}
/** Actions that only exist once migration 008 is applied. */
const needs008 = new Set(["prefer"]);

export function useLiveSession({
  data,
  demo,
  user,
  refreshLeague,
  demoMatch,
  demoVoid,
}: {
  data: Snapshot | null;
  demo: boolean;
  user: string;
  refreshLeague: () => Promise<void>;
  demoMatch: (input: MatchInput, id: string) => void;
  demoVoid: (id: string) => void;
}) {
  const [session, setSession] = useState<LiveSession | null>(null);
  /** Última sesión cerrada de la liga, para el resumen de Inicio. */
  const [lastClosed, setLastClosed] = useState<LiveSession | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const scope = `${data?.league.id || ""}:${user}:${demo}`;
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const current = useRef(session);
  current.current = session;
  const locked = useRef(false);
  const reads = useRef(0);
  const retry = useRef<{
    operation: string;
    scope: string;
    input: Record<string, unknown>;
  } | null>(null);
  const refresh = useCallback(async () => {
    if (demo || !supabase || !data || !user) return;
    const requested = scope;
    const read = ++reads.current;
    const result = await supabase
      .from("live_sessions")
      .select("*")
      .eq("league_id", data.league.id)
      .eq("status", "active")
      .maybeSingle();
    if (requested !== currentScope.current || read !== reads.current) return;
    if (result.error) {
      setError(result.error.message);
      setLoading(false);
      return;
    }
    const next = result.data as LiveSession | null;
    setSession((previous) =>
      previous &&
      next &&
      previous.id === next.id &&
      previous.revision > next.revision
        ? previous
        : next,
    );
    setError("");
    setLoading(false);
    // A delayed historical summary must never hide an already loaded court.
    const closed = await supabase
      .from("live_sessions")
      .select("*")
      .eq("league_id", data.league.id)
      .eq("status", "closed")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (requested !== currentScope.current || read !== reads.current) return;
    if (!closed.error) setLastClosed(closed.data as LiveSession | null);
  }, [data?.league.id, demo, user, scope]);
  // Un gol mueve la sesión varias veces seguidas; con esperar un suspiro se
  // ve igual de al momento y se pide una sola vez desde cada pantalla.
  const nudge = useCoalesced(() => void refresh(), 350);
  useEffect(() => {
    setSession(null);
    // En demostración no hay sesiones guardadas: se enseña la última jornada.
    setLastClosed(
      demo && data
        ? lastDaySession(
            data.matches,
            data.seasons.find((x) => x.status === "active")?.id ?? "",
            data.league.id,
          )
        : null,
    );
    setError("");
    setLoading(!demo && !!data && !!user);
    void refresh();
    if (demo || !data || !supabase) return;
    const client = supabase;
    const channel = client
      .channel(`live:${scope}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "live_sessions",
          filter: `league_id=eq.${data.league.id}`,
        },
        () => nudge(),
      )
      .subscribe();
    // The query, not the event, is the source of truth for a shared court.
    const recover = () => {
      if (navigator.onLine && document.visibilityState === "visible")
        void refresh();
    };
    const timer = window.setInterval(recover, 10000);
    window.addEventListener("online", recover);
    document.addEventListener("visibilitychange", recover);
    return () => {
      void client.removeChannel(channel);
      clearInterval(timer);
      window.removeEventListener("online", recover);
      document.removeEventListener("visibilitychange", recover);
    };
  }, [refresh, scope]);

  const demoApply = (
    action: string,
    fields: LiveFields,
    before: LiveSession | null,
    seasonId: string,
    operation: string,
  ): LiveSession | null => {
    if (!data) throw new Error("No hay liga.");
    if (!before) {
      if (action !== "join")
        throw new Error("No hay ninguna sesión en directo abierta.");
      return {
        id: crypto.randomUUID(),
        league_id: data.league.id,
        season_id: seasonId,
        owner_id: user,
        status: "active",
        state: join(emptyState(), fields.players!),
        revision: 1,
        last_match: null,
        last_before: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }
    const next: LiveSession = { ...before, revision: before.revision + 1 };
    if (action === "join") next.state = join(before.state, fields.players!);
    if (action === "leave") next.state = leave(before.state, fields.player!);
    if (action === "join" || action === "leave") {
      next.last_match = null;
      next.last_before = null;
    }
    if (action === "start")
      next.state = startCourt(
        before.state,
        fields.lineup!,
        fields.series?.best_of,
      );
    if (action === "assign")
      next.state = assignPosts(
        before.state,
        fields.team!,
        fields.defender!,
        fields.forward!,
      );
    if (action === "replace") {
      if (fields.expected_revision !== before.revision)
        throw new Error(
          "La sesión ha cambiado. Vuelve a abrir el cambio de jugadores.",
        );
      next.state = replacePair(
        before.state,
        fields.team!,
        fields.defender!,
        fields.forward!,
      );
      next.last_match = null;
      next.last_before = null;
    }
    if (action === "goal")
      next.state = scoreGoal(
        before.state,
        fields.team!,
        fields.delta!,
        fields.player,
      );
    if (action === "target")
      next.state = setTarget(before.state, fields.goals!);
    if (action === "prefer")
      next.state = setPost(before.state, fields.player!, fields.post ?? null);
    if (action === "result") {
      const board = boardScore(before.state, fields.winner!);
      next.state = before.state.series
        ? seriesResult(before.state, fields.winner!)
        : rotate(before.state, fields.winner!, Math.random());
      next.last_before = before.state;
      next.last_match = crypto.randomUUID();
      demoMatch(
        {
          operation_id: operation,
          season_id: seasonId,
          blue_score: board.blue,
          red_score: board.red,
          winner: fields.winner,
          participants: liveParticipants(before.state),
          scorers: Object.entries(goalsBy(before.state)).map(
            ([player_id, goals]) => ({ player_id, goals }),
          ),
        },
        next.last_match,
      );
    }
    if (action === "undo") {
      if (!before.last_match || !before.last_before)
        throw new Error("No hay resultado para deshacer.");
      demoVoid(before.last_match);
      next.state = before.last_before as LiveState;
      next.last_before = null;
      next.last_match = null;
    }
    if (action === "close") next.status = "closed";
    next.updated_at = new Date().toISOString();
    return next;
  };

  const command = async (
    action: string,
    fields: LiveFields,
    operation: string,
  ) => {
    if (locked.current)
      throw new Error("Espera a que termine la operación anterior.");
    if (!navigator.onLine)
      throw new Error("Sin conexión. No se ha confirmado ningún resultado.");
    const before = current.current;
    const season = data?.seasons.find((s) =>
      action === "close"
        ? s.id === current.current?.season_id
        : before?.season_id
          ? s.id === before.season_id
          : s.status === "active",
    );
    if (!data || !season) throw new Error("No hay temporada activa.");
    const requested = scope;
    locked.current = true;
    try {
      if (demo) {
        const next = demoApply(action, fields, before, season.id, operation);
        if (next && next.status === "closed") setLastClosed(next);
        current.current = next?.status === "active" ? next : null;
        setSession(current.current);
      } else {
        if (!supabase) throw new Error("Inicia sesión.");
        if (
          retry.current?.operation !== operation ||
          retry.current.scope !== scope
        )
          retry.current = {
            operation,
            scope,
            input: {
              ...fields,
              season_id: season.id,
              session_id: before?.id,
              revision: before?.revision,
              operation_id: operation,
            },
          };
        const result = await supabase.rpc("live_session_command", {
          p_league: data.league.id,
          p_action: action,
          p_input: retry.current.input,
        });
        if (result.error) {
          // A database rejection is definite. A lost response must retry the exact request.
          if (result.error.code) retry.current = null;
          void refresh();
          if (
            action === "replace" &&
            /Acción desconocida/.test(result.error.message)
          )
            throw new Error(
              "Cambiar jugadores necesita la migración 009 en la base de datos.",
            );
          if (
            action === "target" &&
            /Acción desconocida/.test(result.error.message)
          )
            throw new Error(
              "Elegir los goles necesita la migración 010 en la base de datos.",
            );
          if (
            needs008.has(action) &&
            /Acción desconocida/.test(result.error.message)
          )
            throw new Error(
              "Esta función necesita la migración 008 en la base de datos.",
            );
          throw new Error(result.error.message);
        }
        if (requested !== currentScope.current) return;
        retry.current = null;
        reads.current++;
        const next = result.data as LiveSession;
        current.current = next.status === "active" ? next : null;
        setSession(current.current);
        // The RPC has already confirmed this write and returned its revision.
        // Release the controls now; historical rankings load independently.
        // Goals, lineups and queue changes only need the returned live state.
        if (["result", "undo", "close", "target"].includes(action))
          void refreshLeague().catch(() => {});
      }
      setError("");
    } finally {
      locked.current = false;
    }
  };
  return { session, lastClosed, loading, error, refresh, command };
}

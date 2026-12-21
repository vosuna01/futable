import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeftRight,
  CheckCircle2,
  LogOut,
  Maximize,
  Minus,
  Play,
  Plus,
  Radio,
  Target,
  Trophy,
  Undo2,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { useLiveSession } from "../data/useLiveSession";
import { useScoreboardStatus } from "../data/useScoreboardStatus";
import { ScoreboardChip } from "./ScoreboardChip";
import {
  playFinal,
  playGoal,
  setSoundEnabled,
  soundEnabled,
  unlockSound,
} from "../data/sounds";
import {
  goalLog,
  goalsBy,
  goalsToWin,
  liveError,
  posts,
  queuePairs,
  seriesToWin,
  winsSeries,
  type LiveState,
} from "../domain/live";
import type { Player, Position, Snapshot, Team } from "../domain/types";
import { teamNames } from "../domain/teams";
import { Avatar, Modal } from "./ui";
import { StartEditor } from "./LiveMatch";
import { PlayerPicker } from "./PlayerPicker";
import { NextMatchIntro } from "./NextMatchIntro";
import { LiveMmrBadge, useLiveMmr } from "./LiveMmr";

import { ratingMatches } from "../domain/competitions";
import { goalCelebration } from "../domain/goal-celebration";
import { characterFor } from "../domain/characters";
import { preloadCharacter } from "./PlayerCharacter";
import { CharacterOutfit } from "./CharacterOutfit";
import { GoalCelebration } from "./GoalCelebration";
import { CupChampions } from "./CupChampions";
const postNames = { defender: "Defensa", forward: "Delantero" } as const;
const shortPost = { defender: "DEF", forward: "DEL" } as const;
/** Madrid on the left and Barça on the right, as everywhere else. */
const shown = ["red", "blue"] as const;

/**
 * Wall tablet for the live match: big targets meant to be hit from a step away.
 * Every write is the same `live_session_command` the phone view and the
 * scoreboard firmware use, so all three stay in step.
 */
export function LiveTablet({
  live,
  data,
  demo,
  user,
  online,
  onExit,
  competitionControls,
}: {
  live: ReturnType<typeof useLiveSession>;
  data: Snapshot;
  demo: boolean;
  user: string;
  online: boolean;
  onExit: () => void;
  competitionControls?: ReactNode;
}) {
  const { session } = live;
  const scoreboard = useScoreboardStatus(data.league.id, demo);
  const state: LiveState | null = session?.state ?? null;
  const [managingCompetition, setManagingCompetition] = useState(false);
  useEffect(
    () => setManagingCompetition(false),
    [session?.season_id, state?.cup_final],
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [confirm, setConfirm] = useState<Team | null>(null),
    [starting, setStarting] = useState(false),
    [adding, setAdding] = useState(false),
    [picking, setPicking] = useState(false),
    [editing, setEditing] = useState<{
      team: Team;
      revision: number;
      session: string;
      defender: string;
      forward: string;
    } | null>(null);
  const lock = useRef(false),
    attempt = useRef<{ key: string; id: string } | null>(null);
  const named = (id: string) => data.players.find((p) => p.id === id);
  const activeSeason =
    data.seasons.find((s) => s.id === session?.season_id) ??
    data.seasons.find((s) => s.status === "active");
  const cup = activeSeason?.competition_kind === "cup";
  const sameSeason = !session || session.season_id === activeSeason?.id;
  // Goals to win: the session's choice, else the season's rule.
  const target = state ? goalsToWin(state, activeSeason?.target ?? 3) : 3;
  /** A team that has reached the target and leads: its win button lights up. */
  const reached = (team: Team) =>
    !!state?.court &&
    state.goals[team] >= target &&
    state.goals[team] > state.goals[team === "red" ? "blue" : "red"];
  const me = demo
    ? data.players[0]
    : data.players.find((p) => p.account_id && p.account_id === user);
  const signedUp =
    !!me &&
    !!state &&
    (state.queue.some((w) => w.id === me.id) ||
      (!!state.court &&
        Object.values(state.court).some(
          (side) => side.defender.id === me.id || side.forward.id === me.id,
        )));
  const canRun =
    (data.role === "admin" || data.role === "scoreboard" || signedUp) &&
    sameSeason;
  const invalid = state ? liveError(state, data.players) : null;
  const scored = state ? goalsBy(state) : {};
  // Before migration 008 the server keeps only the board, not the scorer.
  const scorersPending =
    !demo && !!state?.court && !Array.isArray(state.goal_log);
  const off = !online || busy || !canRun;
  // The match is over once a team reaches the goals to win and leads: the
  // tablet asks to confirm (the scoreboard stops adding and waits for it).
  const finished: Team | null = reached("red")
    ? "red"
    : reached("blue")
      ? "blue"
      : null;
  const log = state ? goalLog(state) : [];

  const castKey = state?.court
    ? Object.values(state.court)
        .flatMap((side) => [side.defender.id, side.forward.id])
        .join(":")
    : "";
  useEffect(() => {
    for (const id of castKey.split(":")) {
      const asset = characterFor({ id });
      if (asset) void preloadCharacter(asset).catch(() => {});
    }
  }, [castKey]);
  // Every new goal, wherever it was scored (tablet, phone or the table's
  // buttons), gets a short celebration with the scorer's face.
  const [cheer, setCheer] = useState<
    (NonNullable<ReturnType<typeof goalCelebration>> & { key: number }) | null
  >(null);
  const cheerSerial = useRef(0);
  const seen = useRef<{ match: string; count: number } | null>(null);
  const matchKey = session && state ? `${session.id}:${state.round}` : "";
  useEffect(() => {
    const count = log.length;
    const before = seen.current;
    seen.current = { match: matchKey, count };
    if (!before || before.match !== matchKey || count <= before.count) {
      setCheer(null);
      return;
    }
    const celebration = goalCelebration(log);
    if (!celebration) return;
    setCheer({ ...celebration, key: ++cheerSerial.current });
    if (!finished) playGoal(celebration.level);
  }, [matchKey, log.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // End of match: a whistle and a victory chord, once each time a team reaches
  // the goals to win (again after "Volver atrás" and a new winning goal).
  const ended = useRef<{ match: string; finished: Team | null } | null>(null);
  useEffect(() => {
    const before = ended.current;
    ended.current = { match: matchKey, finished };
    if (before && before.match === matchKey && !before.finished && finished)
      playFinal(
        !!state && state.goals[finished === "red" ? "blue" : "red"] === 0,
      );
  }, [matchKey, finished]); // eslint-disable-line react-hooks/exhaustive-deps

  // «Siguiente partida»: cada resultado guardado (tablet o botones de la mesa)
  // sube la ronda con la mesa ocupada; se presenta a las parejas unos segundos.
  const [intro, setIntro] = useState<{
    key: number;
    court: NonNullable<LiveState["court"]>;
    stayed: Team | null;
  } | null>(null);
  const lastRound = useRef<{
    session: string;
    round: number;
    court: LiveState["court"];
  } | null>(null);
  useEffect(() => {
    const before = lastRound.current;
    lastRound.current =
      session && state
        ? { session: session.id, round: state.round, court: state.court }
        : null;
    if (
      !before ||
      !session ||
      !state?.court ||
      !before.court ||
      before.session !== session.id ||
      state.round <= before.round
    )
      return;
    const same = (t: Team) =>
      before.court![t].defender.id === state.court![t].defender.id &&
      before.court![t].forward.id === state.court![t].forward.id;
    const stayed: Team | null =
      same("red") && same("blue")
        ? null
        : same("red")
          ? "red"
          : same("blue")
            ? "blue"
            : null;
    setIntro({ key: state.round, court: state.court, stayed });
    // castKey: al empezar no sube la ronda, pero hay que recordar la mesa.
  }, [session?.id, state?.round, castKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!intro) return;
    const timer = setTimeout(() => setIntro(null), NEXT_MATCH_MS);
    return () => clearTimeout(timer);
  }, [intro]);

  // Sound: browsers only allow it after a tap, so the first touch unlocks it.
  const [sound, setSound] = useState(soundEnabled);
  useEffect(() => {
    const unlock = () => unlockSound();
    document.addEventListener("pointerdown", unlock);
    document.addEventListener("keydown", unlock);
    return () => {
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
    };
  }, []);
  const toggleSound = () => {
    const next = !sound;
    setSoundEnabled(next);
    setSound(next);
    unlockSound();
    // Short sample so whoever turns it on hears that it works.
    if (next) setTimeout(playGoal, 150);
  };
  useEffect(() => {
    if (!cheer) return;
    // Bigger celebrations last a little longer.
    const timer = setTimeout(() => setCheer(null), cheer.duration);
    return () => clearTimeout(timer);
  }, [cheer]);

  /** Takes back the latest goal: a double press or a goal that should not count. */
  const takeBackLast = () => {
    const last = log[log.length - 1];
    if (!last) return;
    void run(
      "goal",
      last.player
        ? { team: last.team, delta: -1, player: last.player }
        : { team: last.team, delta: -1 },
      "Último gol anulado. Seguid jugando.",
    );
  };

  // A wall screen must not dim mid-match.
  useEffect(() => {
    let lockScreen: { release: () => Promise<void> } | null = null;
    const request = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (t: "screen") => Promise<typeof lockScreen> };
        };
        if (document.visibilityState === "visible" && nav.wakeLock)
          lockScreen = await nav.wakeLock.request("screen");
      } catch {
        // Not every browser allows it; the tablet's own settings still apply.
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      document.removeEventListener("visibilitychange", request);
      void lockScreen?.release().catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const run = async (
    action: string,
    fields: Parameters<typeof live.command>[1],
    done?: string,
  ) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const key = JSON.stringify({ action, fields });
    if (!attempt.current || attempt.current.key !== key)
      attempt.current = { key, id: crypto.randomUUID() };
    try {
      await live.command(action, fields, attempt.current.id);
      attempt.current = null;
      if (done) setNotice(done);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const fullScreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const court = state?.court ?? null;
  const mmrAtStake = useLiveMmr(data, court, activeSeason);
  const editStale =
    !!editing &&
    (editing.session !== session?.id || editing.revision !== session?.revision);
  const editSide = editing && court ? court[editing.team] : null;
  const editOther =
    editing && court ? court[editing.team === "red" ? "blue" : "red"] : null;
  const editPlayers = data.players.filter(
    (p) =>
      p.active &&
      p.id !== editOther?.defender.id &&
      p.id !== editOther?.forward.id,
  );
  const editChanged =
    !!editing &&
    !!editSide &&
    (editing.defender !== editSide.defender.id ||
      editing.forward !== editSide.forward.id);
  const editMembersChanged =
    !!editing &&
    !!editSide &&
    ![editSide.defender.id, editSide.forward.id].every(
      (id) => id === editing.defender || id === editing.forward,
    );
  const pairs = state ? queuePairs(state.queue) : [];
  const onCourt = court
    ? shown.flatMap((t) => posts.map((p) => court[t][p].id))
    : [];
  const eligible = data.players.filter(
    (p) =>
      p.active &&
      !onCourt.includes(p.id) &&
      !(state?.queue ?? []).some((w) => w.id === p.id),
  );
  /** Flips who of a waiting pair defends: the first one's choice decides. */
  const flipPair = (pair: (typeof pairs)[number]) => {
    const first = state!.queue.find(
      (w) => w.id === pair.defender?.id || w.id === pair.forward?.id,
    )!;
    const now: Position =
      pair.defender?.id === first.id ? "defender" : "forward";
    void run(
      "prefer",
      { player: first.id, post: now === "defender" ? "forward" : "defender" },
      "Puestos de la pareja cambiados.",
    );
  };

  // Who plays next once this result is confirmed (not mid-series or after a
  // cup final, where the same pairs stay or the day ends).
  const nextUp =
    !finished || !state?.court
      ? ""
      : state.series && !winsSeries(state, finished)
        ? "Siguiente: la misma partida, sigue la serie."
        : state.cup_final
          ? ""
          : pairs.length
            ? `Siguiente: entran ${[pairs[0].defender, pairs[0].forward]
                .map((w) => (w ? named(w.id)?.name || "?" : "un perdedor"))
                .join(" y ")}.`
            : "Siguiente: nadie espera, los perdedores vuelven a entrar.";

  return (
    <div className="tablet" aria-label="Marcador de pared">
      <header className="tablet-bar">
        <span className="tablet-title">
          <Radio size={22} /> FutABLE ·{" "}
          {cup ? activeSeason?.name : "Liga Mediodía"}
        </span>
        {competitionControls && (
          <button
            className="tablet-icon"
            aria-label="Gestionar Liga y Copa Afterwork"
            title="Gestionar Liga y Copa Afterwork"
            onClick={() => setManagingCompetition(true)}
          >
            <Trophy />
          </button>
        )}
        {state && (
          <button
            className="tablet-target"
            disabled={off}
            aria-label={`Partidas a ${target} goles. Cambiar`}
            onClick={() => setPicking(true)}
          >
            <Target size={20} /> A {target} goles
          </button>
        )}
        {state?.series && (
          <span
            className="tablet-series"
            aria-label={`Serie al mejor de ${state.series.best_of}: Madrid ${state.series.wins.red}, Barça ${state.series.wins.blue}`}
          >
            <Trophy size={18} /> Serie · Madrid <b>{state.series.wins.red}</b>–
            <b>{state.series.wins.blue}</b> Barça · al mejor de{" "}
            {state.series.best_of}
          </span>
        )}
        <span className={`connection ${online ? "" : "offline"}`}>
          <i />
          {demo ? "Demostración" : online ? "Conectado" : "Sin conexión"}
        </span>
        {scoreboard && <ScoreboardChip status={scoreboard} />}
        <button
          className="tablet-icon"
          onClick={toggleSound}
          aria-label={sound ? "Silenciar sonidos" : "Activar sonidos"}
          aria-pressed={sound}
        >
          {sound ? <Volume2 size={22} /> : <VolumeX size={22} />}
        </button>
        <button
          className="tablet-icon"
          onClick={fullScreen}
          aria-label="Pantalla completa"
        >
          <Maximize size={22} />
        </button>
        <button
          className="tablet-icon"
          onClick={onExit}
          aria-label="Salir del modo tablet"
        >
          <LogOut size={22} />
        </button>
      </header>

      {(error || live.error) && (
        <div role="alert" className="tablet-alert">
          {error || live.error}
          <button onClick={() => void live.refresh()}>Actualizar</button>
        </div>
      )}
      {notice && (
        <p role="status" className="tablet-notice">
          {notice}
        </p>
      )}
      {invalid && <p className="tablet-alert">{invalid}</p>}
      {!sameSeason && (
        <p className="tablet-alert">
          La sesión abierta es de otra temporada. Ciérrala desde el móvil.
        </p>
      )}
      {!canRun && session && sameSeason && (
        <p className="tablet-alert">
          Esta cuenta solo puede mirar. Inicia sesión con la cuenta de la tablet
          o con la de alguien fichado.
        </p>
      )}

      {activeSeason?.rating_epoch && (
        <p className={`competition-context ${cup ? "is-cup" : "is-league"}`}>
          {cup ? activeSeason.name : "Liga Mediodía"} ·{" "}
          {cup
            ? "Los resultados no cambian el MMR de Liga"
            : "MMR de Liga · inicio en 1000"}
          {state?.cup_final ? " · FINAL DE COPA" : ""}
        </p>
      )}
      {managingCompetition && (
        <Modal
          title="Competiciones de la mesa"
          onClose={() => setManagingCompetition(false)}
        >
          {competitionControls}
          <button
            className="primary"
            onClick={() => setManagingCompetition(false)}
          >
            Volver al marcador
          </button>
        </Modal>
      )}
      {live.loading ? (
        <p className="tablet-empty">Buscando la sesión…</p>
      ) : !session || !state ? (
        <div className="tablet-empty">
          <h1>No hay partida en directo.</h1>
          <p>Apunta al primero para abrir la sesión del día.</p>
          <button
            className="tablet-start"
            disabled={busy || !online || !activeSeason || !eligible.length}
            onClick={() => setAdding(true)}
          >
            <UserPlus size={26} /> Apuntar
          </button>
        </div>
      ) : (
        <>
          {court ? (
            <main className="tablet-court">
              {shown.map((team) => (
                <section
                  key={team}
                  className={`tablet-team ${team}`}
                  aria-label={teamNames[team]}
                >
                  <div className="tablet-team-head">
                    <h2>{teamNames[team]}</h2>
                    <div className="tablet-team-actions">
                      <button
                        className="tablet-swap"
                        aria-label="Intercambiar defensa y delantero"
                        disabled={off}
                        onClick={() =>
                          void run(
                            "assign",
                            {
                              team,
                              defender: court[team].forward.id,
                              forward: court[team].defender.id,
                            },
                            `${teamNames[team]}: puestos intercambiados.`,
                          )
                        }
                      >
                        <ArrowLeftRight size={20} /> Intercambiar
                      </button>
                      <button
                        className="tablet-swap"
                        aria-label={`Cambiar jugadores de ${teamNames[team]}`}
                        disabled={off}
                        onClick={() => {
                          setError("");
                          setEditing({
                            team,
                            revision: session.revision,
                            session: session.id,
                            defender: court[team].defender.id,
                            forward: court[team].forward.id,
                          });
                        }}
                      >
                        <UserPlus size={20} /> Jugadores
                      </button>
                    </div>
                    <strong
                      className="tablet-score"
                      aria-label={`Goles ${teamNames[team]}`}
                    >
                      {state.goals[team]}
                    </strong>
                  </div>
                  <LiveMmrBadge
                    preview={mmrAtStake?.[team]}
                    className="live-mmr-wall"
                  />
                  {posts.map((post) => {
                    const id = court[team][post].id;
                    const player = named(id);
                    return (
                      <div key={post} className="tablet-player">
                        <button
                          className="tablet-scorer"
                          disabled={off}
                          aria-label={`Gol de ${player?.name || "jugador"}`}
                          onClick={() =>
                            void run("goal", { team, delta: 1, player: id })
                          }
                        >
                          <Avatar
                            player={player || { name: "?", avatar_url: null }}
                          />
                          <span>
                            <small>{postNames[post]}</small>
                            <strong>{player?.name || "Libre"}</strong>
                          </span>
                          <b className="tablet-tally">
                            {scored[id] ? `⚽ ${scored[id]}` : "+ gol"}
                          </b>
                        </button>
                        <button
                          className="tablet-minus"
                          disabled={off || !scored[id]}
                          aria-label={`Quitar gol de ${player?.name || "jugador"}`}
                          onClick={() =>
                            void run("goal", { team, delta: -1, player: id })
                          }
                        >
                          <Minus size={22} />
                        </button>
                      </div>
                    );
                  })}
                  <div className="tablet-goal-row">
                    <button
                      className={`tablet-goal ${team}`}
                      disabled={off}
                      onClick={() => void run("goal", { team, delta: 1 })}
                    >
                      <Plus size={26} /> Gol {teamNames[team]}
                    </button>
                    <button
                      className="tablet-minus"
                      disabled={off || !state.goals[team]}
                      aria-label={`Anular gol de ${teamNames[team]}`}
                      onClick={() => void run("goal", { team, delta: -1 })}
                    >
                      <Minus size={26} />
                    </button>
                  </div>
                  <button
                    className={`tablet-win ${team} ${reached(team) ? "ready" : ""} ${state.goals.red + state.goals.blue === 0 ? "idle" : ""}`}
                    disabled={off || !!invalid}
                    onClick={() => setConfirm(team)}
                  >
                    <CheckCircle2 size={26} /> Gana {teamNames[team]}
                  </button>
                </section>
              ))}
            </main>
          ) : activeSeason?.cup_result ? (
            <CupChampions season={activeSeason} data={data} />
          ) : (
            <div className="tablet-empty">
              {state.last_series && (
                <p className="tablet-last-series">
                  🏆 {teamNames[state.last_series.winner]} gana la serie{" "}
                  {state.last_series.wins[state.last_series.winner]}–
                  {
                    state.last_series.wins[
                      state.last_series.winner === "red" ? "blue" : "red"
                    ]
                  }{" "}
                  ·{" "}
                  {posts
                    .map(
                      (p) =>
                        named(
                          state.last_series!.court[state.last_series!.winner][p]
                            .id,
                        )?.name,
                    )
                    .filter(Boolean)
                    .join(" y ")}
                </p>
              )}
              <h1>
                {state.queue.length >= 4
                  ? "Ya sois cuatro."
                  : `Faltan ${4 - state.queue.length} para empezar.`}
              </h1>
              <button
                className="tablet-start"
                disabled={off || state.queue.length < 4}
                onClick={() => setStarting(true)}
              >
                <Play size={26} /> Empezar partida
              </button>
            </div>
          )}

          {scorersPending && (
            <p className="tablet-hint">
              Los goles por jugador se guardarán cuando se aplique la migración
              008. Mientras, cuentan para el equipo.
            </p>
          )}

          <section
            className={`tablet-queue ${court ? "" : "lobby"}`}
            aria-label="Cola"
          >
            <div className="tablet-queue-head">
              <h2>Cola · {state.queue.length} esperando</h2>
              {session.last_match && canRun && (
                <button
                  className="tablet-secondary"
                  disabled={busy || !online}
                  onClick={() =>
                    void run(
                      "undo",
                      {},
                      "Resultado anulado. La cola vuelve a como estaba.",
                    )
                  }
                >
                  <Undo2 size={20} /> Deshacer último resultado
                </button>
              )}
              <button
                className="tablet-secondary"
                disabled={busy || !online || !eligible.length}
                onClick={() => setAdding(true)}
              >
                <UserPlus size={20} /> Apuntar
              </button>
            </div>
            {pairs.length ? (
              <ol className="tablet-pairs">
                {pairs.map((pair, i) => (
                  <li
                    key={(pair.defender?.id || "") + (pair.forward?.id || "")}
                  >
                    <span className="tablet-turn">
                      {i === 0 ? "Entran" : `${i + 1}ª`}
                    </span>
                    {(["defender", "forward"] as const).map((post) => {
                      const w = pair[post];
                      return (
                        <span key={post} className="tablet-waiting">
                          <small>{shortPost[post]}</small>
                          {w ? (
                            <>
                              <strong>{named(w.id)?.name || "?"}</strong>
                              <button
                                className="tablet-x"
                                aria-label={`Quitar a ${named(w.id)?.name || "jugador"} de la cola`}
                                disabled={off}
                                onClick={() =>
                                  void run("leave", { player: w.id })
                                }
                              >
                                <X size={16} />
                              </button>
                            </>
                          ) : (
                            <em>un perdedor</em>
                          )}
                        </span>
                      );
                    })}
                    <button
                      className="tablet-pair-swap"
                      disabled={off}
                      aria-label={`Cambiar puestos de la pareja ${i + 1}`}
                      onClick={() => flipPair(pair)}
                    >
                      <ArrowLeftRight size={20} />
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="tablet-muted">
                Nadie espera. Los perdedores vuelven a entrar.
              </p>
            )}
          </section>
        </>
      )}

      {editing && (
        <Modal
          title={`Cambiar jugadores de ${teamNames[editing.team]}`}
          onClose={() => {
            if (!busy) setEditing(null);
          }}
        >
          <form
            className="tablet-replace-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (off || editStale || !editChanged || !editSide) return;
              void run(
                editMembersChanged ? "replace" : "assign",
                {
                  team: editing.team,
                  defender: editing.defender,
                  forward: editing.forward,
                  expected_revision: editing.revision,
                },
                `${teamNames[editing.team]}: jugadores actualizados.`,
              ).then((saved) => {
                if (saved) setEditing(null);
              });
            }}
          >
            {posts.map((post) => (
              <label key={post}>
                {postNames[post]}
                <select
                  value={editing[post]}
                  disabled={off || editStale}
                  onChange={(e) => {
                    const value = e.target.value;
                    setEditing((current) =>
                      current ? { ...current, [post]: value } : null,
                    );
                  }}
                >
                  {editPlayers.map((p) => (
                    <option
                      key={p.id}
                      value={p.id}
                      disabled={
                        p.id ===
                        editing[post === "defender" ? "forward" : "defender"]
                      }
                    >
                      {p.name}
                      {state?.queue.some((w) => w.id === p.id)
                        ? " · En la cola"
                        : ""}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <p className="tablet-replace-note">
              {editMembersChanged
                ? "El marcador vuelve a 0–0 y se borran los goles de esta partida sin guardar un resultado. Quienes salen vuelven a la cola; el otro equipo se mantiene."
                : "Si solo intercambias los puestos, se conservan los goles. Al sustituir jugadores por otras personas, el marcador vuelve a 0–0 y quienes salen vuelven a la cola."}
            </p>
            {editStale && (
              <p role="alert">
                La sesión ha cambiado. Cierra este diálogo y vuelve a abrirlo
                para revisar la pareja actual.
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="modal-actions">
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => setEditing(null)}
              >
                Cancelar
              </button>
              <button
                className="primary"
                disabled={
                  off ||
                  editStale ||
                  !editChanged ||
                  ![editing.defender, editing.forward].every((id) =>
                    editPlayers.some((p) => p.id === id),
                  ) ||
                  editing.defender === editing.forward
                }
              >
                Guardar pareja
              </button>
            </div>
          </form>
        </Modal>
      )}
      {intro && state?.court && !finished && (
        <NextMatchIntro
          key={intro.key}
          court={intro.court}
          stayed={intro.stayed}
          series={
            state.series
              ? {
                  game: state.series.wins.red + state.series.wins.blue + 1,
                  bestOf: state.series.best_of,
                }
              : null
          }
          named={named}
          loadouts={data.loadouts}
          onDone={() => setIntro(null)}
        />
      )}
      {cheer && !finished && state?.court && (
        <GoalCelebration
          key={cheer.key}
          celebration={cheer}
          player={cheer.player ? named(cheer.player) : undefined}
          score={state.goals}
          items={data.loadouts?.[cheer.player ?? ""] ?? []}
        />
      )}
      {finished && state?.court && !confirm && (
        <div
          className={`tablet-final ${finished}`}
          role="dialog"
          aria-modal="true"
          aria-label="Fin de partida"
        >
          <div className="tablet-final-card">
            <span className="tablet-final-kicker">
              {state.series
                ? winsSeries(state, finished)
                  ? "FIN DE LA SERIE"
                  : `PARTIDA ${state.series.wins.blue + state.series.wins.red + 1} · AL MEJOR DE ${state.series.best_of}`
                : "FIN DE PARTIDA"}
            </span>
            <h2>
              🏆 Gana {teamNames[finished]}
              {state.series && winsSeries(state, finished) && " la serie"}
            </h2>
            {state.series && (
              <p className="tablet-final-series">
                Serie: Madrid{" "}
                <b>{state.series.wins.red + (finished === "red" ? 1 : 0)}</b> –{" "}
                <b>{state.series.wins.blue + (finished === "blue" ? 1 : 0)}</b>{" "}
                Barça
                {!winsSeries(state, finished) &&
                  ` · gana quien llegue a ${seriesToWin(state.series.best_of)}`}
              </p>
            )}
            <div className="tablet-final-faces">
              {posts.map((post) => {
                const player = named(state.court![finished][post].id);
                return (
                  <figure key={post}>
                    <span className="winner-character">
                      {player ? (
                        <CharacterOutfit
                          player={player}
                          mood="victory"
                          items={data.loadouts?.[player.id] ?? []}
                        />
                      ) : (
                        <Avatar
                          player={{ name: "?", avatar_url: null }}
                          size="large"
                        />
                      )}
                    </span>
                    <figcaption>{player?.name || "?"}</figcaption>
                  </figure>
                );
              })}
            </div>
            <p className="tablet-final-score" aria-label="Resultado">
              Madrid <b>{state.goals.red}</b> · <b>{state.goals.blue}</b> Barça
            </p>
            <LosersCorner
              team={finished === "red" ? "blue" : "red"}
              losers={posts.map((post) =>
                named(
                  state.court![finished === "red" ? "blue" : "red"][post].id,
                ),
              )}
              scored={state.goals[finished === "red" ? "blue" : "red"]}
              conceded={state.goals[finished]}
              seed={matchKey}
            />
            {nextUp && <p className="tablet-final-next">{nextUp}</p>}
            <div className="tablet-final-actions">
              <button
                className="tablet-final-back"
                disabled={off || !log.length}
                onClick={takeBackLast}
              >
                <Undo2 size={22} /> Volver atrás
              </button>
              <button
                className="tablet-final-confirm"
                disabled={off || !!invalid}
                onClick={() =>
                  void run(
                    "result",
                    { winner: finished },
                    state.cup_final &&
                      (!state.series || winsSeries(state, finished))
                      ? "Copa decidida. Trofeo para los campeones."
                      : `Gana ${teamNames[finished]}. Siguiente partida.`,
                  )
                }
              >
                <CheckCircle2 size={24} /> Confirmar
              </button>
            </div>
            <p className="tablet-final-note">
              También se confirma pulsando en la mesa el botón de gol de
              cualquier jugador del {teamNames[finished]}. «Volver atrás» quita
              el último gol, por si se pulsó dos veces o no valía.
            </p>
          </div>
        </div>
      )}
      {confirm && state?.court && (
        <Modal
          title={`¿Gana ${teamNames[confirm]}?`}
          onClose={() => setConfirm(null)}
        >
          <p className="tablet-confirm-score">
            Madrid {state.goals.red} · {state.goals.blue} Barça
          </p>
          <div className="modal-actions">
            <button className="text-button" onClick={() => setConfirm(null)}>
              Cancelar
            </button>
            <button
              className="primary"
              disabled={busy || !online}
              onClick={() => {
                const winner = confirm;
                setConfirm(null);
                void run(
                  "result",
                  { winner },
                  state.cup_final &&
                    (!state.series || winsSeries(state, winner))
                    ? "Copa decidida. Trofeo para los campeones."
                    : `Gana ${teamNames[winner]}. Entra la siguiente pareja.`,
                );
              }}
            >
              Guardar resultado
            </button>
          </div>
        </Modal>
      )}
      {starting && state && (
        <StartEditor
          queue={state.queue}
          players={data.players}
          competition={activeSeason}
          canFinal={data.role === "admin"}
          busy={busy}
          onClose={() => setStarting(false)}
          target={target}
          onStart={async (lineup, { bestOf, goals, isFinal }) => {
            setStarting(false);
            if (goals !== target) await run("target", { goals });
            await run(
              "start",
              {
                lineup,
                ...(bestOf ? { series: { best_of: bestOf } } : {}),
                ...(isFinal ? { is_final: true } : {}),
              },
              bestOf
                ? `Serie al mejor de ${bestOf} en marcha.`
                : "Partida en marcha.",
            );
          }}
        />
      )}
      {picking && state && (
        <Modal title="¿A cuántos goles?" onClose={() => setPicking(false)}>
          <p className="rule-note">
            Vale para esta partida y las siguientes de hoy. Sin elegir, manda la
            temporada ({activeSeason?.target ?? 3}).
          </p>
          <div className="tablet-target-grid">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((goals) => (
              <button
                key={goals}
                className={goals === target ? "selected" : ""}
                aria-pressed={goals === target}
                disabled={busy || !online}
                onClick={() => {
                  setPicking(false);
                  void run(
                    "target",
                    { goals },
                    `Partidas a ${goals} ${goals === 1 ? "gol" : "goles"}.`,
                  );
                }}
              >
                {goals}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {adding && (
        <Modal title="Apuntar a la cola" onClose={() => setAdding(false)}>
          <PlayerPicker
            players={eligible}
            disabled={busy || !online}
            onPickMany={(ids) => {
              setAdding(false);
              void run(
                "join",
                { players: ids },
                ids.length === 1
                  ? `${named(ids[0])?.name ?? "Jugador"} a la cola.`
                  : `${ids.length} jugadores a la cola.`,
              );
            }}
          />
        </Modal>
      )}
    </div>
  );
}

/** Lo que dura la presentación de la siguiente partida. */
const NEXT_MATCH_MS = 4500;

const taunts = [
  "A la cola, campeones 🪑",
  "Pagáis la ronda ☕",
  "Os han pintado la cara 🎨",
  "Volved cuando sepáis jugar 🍼",
  "Eso no ha sido un partido, ha sido un paseo 🚶",
  "Mañana más (o no) 🙃",
];

/** The losers, in grey and in tears, with a taunt. 0 goals = ¡ZAPATERO! */
function LosersCorner({
  team,
  losers,
  scored,
  conceded,
  seed,
}: {
  team: Team;
  losers: (Player | undefined)[];
  scored: number;
  conceded: number;
  seed: string;
}) {
  // Same taunt for the whole end screen of a match (no flicker on re-render).
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const shutout = scored === 0 && conceded > 0;
  return (
    <div
      className={`tablet-losers ${team}`}
      aria-label={`Pierde ${teamNames[team]}`}
    >
      {shutout && <span className="tablet-zapatero">¡ZAPATERO!</span>}
      <div className="tablet-losers-faces">
        {losers.map((player, i) => (
          <figure key={i}>
            <Avatar
              player={player || { name: "?", avatar_url: null }}
              size="small"
            />
            <span className="tablet-tear" aria-hidden="true">
              😭
            </span>
            <figcaption>{player?.name || "?"}</figcaption>
          </figure>
        ))}
      </div>
      <p className="tablet-taunt">
        {shutout
          ? `El ${teamNames[team]} se va sin marcar: ¡por debajo de la mesa! 🐢`
          : taunts[h % taunts.length]}
      </p>
    </div>
  );
}

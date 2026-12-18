import { useMemo, useRef, useState } from "react";
import { CupChampions } from "./CupChampions";
import type { ReactNode } from "react";
import {
  ArrowLeftRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Minus,
  Play,
  Plus,
  Radio,
  Tablet,
  Ticket,
  Target,
  TrendingUp,
  Undo2,
  UserPlus,
  X,
} from "lucide-react";
import type { useLiveSession } from "../data/useLiveSession";
import type { Lineup, LiveState } from "../domain/live";
import {
  liveError,
  playedBy,
  posts,
  proposedLineup,
  SERIES_LENGTHS,
  seriesToWin,
  sides,
  type Waiting,
} from "../domain/live";
import { liveForecast, MMR_ODDS_ENABLED } from "../domain/mmr-odds";
import type { CoinMarket } from "../domain/coins";
import type { Player, Snapshot, Team } from "../domain/types";
import { teamNames } from "../domain/teams";
import { Avatar, Modal } from "./ui";
import { PlayerPicker } from "./PlayerPicker";
import { LiveMmrBadge, useLiveMmr } from "./LiveMmr";
import { SessionStats } from "./SessionStats";
import type { MmrState } from "../domain/mmr";
import type { Penalty } from "../domain/mmr-penalty";

import { ratingMatches } from "../domain/competitions";
const postNames = { defender: "Defensa", forward: "Delantero" } as const;
/** Madrid on the left and Barça on the right, as on the score form. */
const shown = ["red", "blue"] as const;
/** The four posts of the starting picker, in the order they are drawn. */
const slotOrder = [
  { team: "red", post: "defender" },
  { team: "red", post: "forward" },
  { team: "blue", post: "defender" },
  { team: "blue", post: "forward" },
] as const;

function PlayerChip({
  player,
  caption,
}: {
  player: Player | undefined;
  caption?: string;
}) {
  return (
    <div className="live-chip">
      <Avatar
        player={player || { name: "Libre", avatar_url: null }}
        size="small"
      />
      <span>
        <strong>{player?.name || "Libre"}</strong>
        {caption && <small>{caption}</small>}
      </span>
    </div>
  );
}

export function LiveMatch({
  live,
  data,
  me,
  user,
  online,
  onTablet,
  betting,
  market,
  mmr = null,
  mmrPenalties = null,
}: {
  live: ReturnType<typeof useLiveSession>;
  data: Snapshot;
  me: Player | undefined;
  user: string;
  online: boolean;
  onTablet?: () => void;
  betting?: ReactNode;
  market?: CoinMarket | null;
  mmr?: MmrState | null;
  mmrPenalties?: Map<string, Penalty> | null;
}) {
  const { session } = live;
  const state: LiveState | null = session?.state ?? null;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [adding, setAdding] = useState(false),
    [targeting, setTargeting] = useState(false),
    [draftTarget, setDraftTarget] = useState(3),
    [starting, setStarting] = useState(false),
    [closing, setClosing] = useState(false),
    [sorting, setSorting] = useState<Team | null>(null),
    [showStats, setShowStats] = useState(false);
  const lock = useRef(false),
    attempt = useRef<{ key: string; id: string } | null>(null);
  const named = (id: string) => data.players.find((p) => p.id === id);
  const activeSeason =
    data.seasons.find((s) => s.id === session?.season_id) ??
    data.seasons.find((s) => s.status === "active");
  const cup = activeSeason?.competition_kind === "cup";
  const sameSeason = !session || session.season_id === activeSeason?.id;
  const onCourt = state?.court
    ? sides.flatMap((t) => posts.map((p) => state.court![t][p].id))
    : [];
  const waitingAt = me
    ? (state?.queue.findIndex((w) => w.id === me.id) ?? -1)
    : -1;
  const playing = !!me && onCourt.includes(me.id);
  const signedUp = playing || waitingAt >= 0;
  const canRun =
    (signedUp || data.role === "admin" || data.role === "scoreboard") &&
    sameSeason;
  // Any member of the league may close the day (migration 011); matches stay.
  const canClose = !!session;
  const invalid = state ? liveError(state, data.players) : null;
  const mmrAtStake = useLiveMmr(data, state?.court, activeSeason);

  const odds = useMemo(
    () =>
      state?.court && activeSeason
        ? liveForecast(
            state,
            data.players,
            ratingMatches(data, activeSeason, true),
            activeSeason,
          )
        : null,
    [state, data.players, data.matches, activeSeason],
  );

  const quotes =
    market &&
    market.session_id === session?.id &&
    market.revision === session.revision
      ? market.odds
      : null;

  const run = async (
    action: string,
    fields: Parameters<typeof live.command>[1],
  ) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const key = JSON.stringify({ action, fields });
    if (!attempt.current || attempt.current.key !== key)
      attempt.current = { key, id: crypto.randomUUID() };
    try {
      await live.command(action, fields, attempt.current.id);
      attempt.current = null;
      if (action === "start") {
        setStarting(false);
        setNotice("Partida en marcha. Que gane el mejor.");
      }
      if (action === "join") {
        setAdding(false);
        setNotice("Fichado. Ya estás en la cola.");
      }
      // The rotation dialog carries the news, so no banner is needed here.
      if (action === "result")
        setSorting(fields.winner === "blue" ? "red" : "blue");
      if (action === "assign") {
        setSorting(null);
        setNotice("Puestos repartidos.");
      }
      if (action === "undo") {
        setSorting(null);
        setNotice("Resultado anulado. La cola vuelve a como estaba.");
      }
      if (action === "close") {
        setClosing(false);
        setNotice("Sesión cerrada. Los resultados se conservan.");
      }
      if (action === "target") {
        setTargeting(false);
        setNotice(`Partidas a ${fields.goals} goles.`);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const canStart = !!state && !state.court && state.queue.length >= 4;
  const eligible = data.players.filter(
    (p) =>
      p.active &&
      !onCourt.includes(p.id) &&
      !(state?.queue ?? []).some((w) => w.id === p.id),
  );

  return (
    <section className="live-match" aria-label="Partida en directo">
      <div className="live-heading">
        <div>
          <h1>
            <Radio />
            <span>
              Partida en directo<i>.</i>
            </span>
          </h1>
        </div>
        {me && !signedUp && session && (
          <button
            className="primary live-join"
            disabled={busy || !online || !activeSeason}
            onClick={() => void run("join", { players: [me.id] })}
          >
            <Ticket size={18} /> Fitxo
          </button>
        )}
      </div>

      {(error || live.error) && (
        <div role="alert" className="error">
          {error || live.error}
          <button className="text-button" onClick={() => void live.refresh()}>
            Actualizar sesión
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="live-notice">
          {notice}
        </p>
      )}
      {invalid && <p className="error">{invalid}</p>}
      {!sameSeason && (
        <p className="error">
          Esta sesión es de otra temporada. Ciérrala antes de abrir una nueva.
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
      {live.loading ? (
        <p>Buscando una sesión abierta…</p>
      ) : !session ? (
        <div className="panel live-empty">
          <Radio size={44} />
          <h2>Nadie ha fichado todavía.</h2>
          <p>
            El primero en ficharse abre la sesión del día. A partir de cuatro,
            podéis preparar los equipos y pulsar «Empezar partida».
          </p>
          {me ? (
            <button
              className="primary"
              disabled={!online || !activeSeason || busy}
              onClick={() => void run("join", { players: [me.id] })}
            >
              <Ticket size={18} /> Fitxo
            </button>
          ) : (
            <p className="rule-note">
              Tu cuenta todavía no tiene ficha de jugador en esta liga.
            </p>
          )}
        </div>
      ) : (
        <>
          {/* Sin fichar, el botón Fitxo de la cabecera ya lo dice todo. */}
          {(signedUp || !me) && (
            <div
              className={`live-status ${signedUp ? "in" : "out"}`}
              role="status"
            >
              <Ticket size={19} />
              <strong>
                {playing
                  ? "Estás jugando"
                  : waitingAt >= 0
                    ? "Estás fichado"
                    : data.role === "admin"
                      ? "Administras la liga"
                      : "No estás fichado"}
              </strong>
              <span>
                {playing
                  ? "Ahora mismo en la pista"
                  : waitingAt >= 0
                    ? `${waitingAt + 1}º de la cola · ${state?.court && waitingAt < 2 ? "entras en la próxima pareja" : `${waitingAt} por delante`}`
                    : "Toca Fitxo para entrar en la cola"}
              </span>
            </div>
          )}

          <div className="live-session-tools">
            <span>
              <Target size={16} />
              Partidas a{" "}
              <b>{state?.target ?? activeSeason?.target ?? 3} goles</b>
              {state?.series && (
                <>
                  {" "}
                  · Serie Madrid <b>{state.series.wins.red}</b>–
                  <b>{state.series.wins.blue}</b> Barça (al mejor de{" "}
                  {state.series.best_of})
                </>
              )}
            </span>
            <button
              className="text-button"
              aria-label="Cambiar objetivo de goles"
              disabled={!canRun || busy || !online}
              onClick={() => {
                setDraftTarget(state?.target ?? activeSeason?.target ?? 3);
                setTargeting(true);
              }}
            >
              Cambiar objetivo
            </button>
          </div>

          {state!.court ? (
            <>
              <div className="live-teams">
                {shown.map((team) => (
                  <article key={team} className={`live-team ${team}`}>
                    <h2>{teamNames[team]}</h2>
                    <strong
                      className="live-score"
                      aria-label={`Goles ${teamNames[team]}`}
                    >
                      {state!.goals[team]}
                    </strong>
                    <LiveMmrBadge preview={mmrAtStake?.[team]} />
                    {posts.map((post) => (
                      <PlayerChip
                        key={post}
                        player={named(state!.court![team][post].id)}
                        caption={postNames[post]}
                      />
                    ))}
                    <div className="live-goal-row">
                      <button
                        className={`live-goal ${team}`}
                        disabled={!online || busy || !canRun}
                        onClick={() => void run("goal", { team, delta: 1 })}
                      >
                        <Plus size={17} /> Gol
                      </button>
                      <button
                        className="live-goal-undo"
                        aria-label={`Anular gol de ${teamNames[team]}`}
                        disabled={
                          !online || busy || !canRun || !state!.goals[team]
                        }
                        onClick={() => void run("goal", { team, delta: -1 })}
                      >
                        <Minus size={17} />
                      </button>
                    </div>
                    <button
                      className={`live-win ${team} ${state!.goals[team] >= (state!.target ?? activeSeason?.target ?? 3) ? "ready" : ""}`}
                      disabled={!online || busy || !canRun || !!invalid}
                      onClick={() => void run("result", { winner: team })}
                    >
                      <CheckCircle2 size={21} />{" "}
                      {busy ? "Guardando…" : `Gana ${teamNames[team]}`}
                    </button>
                  </article>
                ))}
              </div>

              {canRun && session.last_match && (
                <div className="live-controls">
                  <button
                    className="secondary"
                    disabled={busy || !online}
                    onClick={() => void run("undo", {})}
                  >
                    <Undo2 size={17} /> Deshacer último resultado
                  </button>
                </div>
              )}
              {odds && (
                <div className="live-bet">
                  <div className="live-bet-head">
                    <TrendingUp size={17} />
                    <strong>PRONÓSTICO DE LA PISTA</strong>
                  </div>
                  <div className="live-bet-rows">
                    {shown.map((team) => (
                      <div
                        key={team}
                        className={`live-bet-row ${odds.favourite === team ? "favourite" : ""}`}
                      >
                        <span>{teamNames[team]}</span>
                        <b>{Math.round(odds[team].probability * 100)}%</b>
                        <small>
                          {quotes
                            ? `Cuota ${quotes[team].toFixed(2)}`
                            : "estimado"}
                        </small>
                      </div>
                    ))}
                  </div>
                  <p className="rule-note">
                    {MMR_ODDS_ENABLED
                      ? "Probabilidad según el MMR de cada pareja."
                      : "Probabilidad estimada según el historial."}{" "}
                    Solo se puede apostar con 0–0.
                  </p>
                </div>
              )}

              {betting}
            </>
          ) : activeSeason?.cup_result ? (
            <CupChampions season={activeSeason} data={data} />
          ) : (
            <div className="panel live-waiting">
              <Clock size={40} />
              <h2>
                {canStart
                  ? "Ya sois cuatro."
                  : `Faltan ${4 - (state?.queue.length ?? 0)} para empezar.`}
              </h2>
              <p>
                {canStart
                  ? "Se colocan los cuatro primeros de la cola. Puedes moverlos antes de arrancar."
                  : "En cuanto haya cuatro fichados se puede montar la primera partida."}
              </p>
              <button
                className="primary"
                disabled={!canStart || busy || !online || !canRun}
                onClick={() => setStarting(true)}
              >
                <Play size={18} /> Empezar partida
              </button>
            </div>
          )}

          <section className="panel live-queue">
            <div className="live-queue-heading">
              <h2>Cola</h2>
              <span>{state!.queue.length} esperando</span>
            </div>
            {state!.queue.length >= 2 && state!.court && (
              <p className="next-pair">
                <strong>Próxima pareja</strong>
                <span>
                  {state!.queue
                    .slice(0, 2)
                    .map((w) => named(w.id)?.name ?? "Jugador")
                    .join(" y ")}
                </span>
              </p>
            )}
            {state!.queue.length ? (
              <ol>
                {state!.queue.map((w, i) => (
                  <li key={w.id}>
                    <span className="live-turn">{i + 1}</span>
                    <PlayerChip
                      player={named(w.id)}
                      caption={
                        !playedBy(state!, w.id)
                          ? "Aún no ha jugado · prioridad"
                          : state!.round - w.since > 0
                            ? `Esperando ${state!.round - w.since} ${state!.round - w.since === 1 ? "ronda" : "rondas"}`
                            : "Recién salido de la pista"
                      }
                    />
                    {(w.id === me?.id ||
                      data.role === "admin" ||
                      data.role === "scoreboard" ||
                      signedUp) && (
                      <button
                        className="icon-button"
                        aria-label={`Quitar a ${named(w.id)?.name || "jugador"} de la cola`}
                        disabled={busy || !online}
                        onClick={() => void run("leave", { player: w.id })}
                      >
                        <X size={17} />
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">
                Nadie espera. Los perdedores vuelven a entrar hasta que fiche
                alguien más.
              </p>
            )}
            <button
              className="secondary"
              disabled={busy || !online || !eligible.length}
              onClick={() => setAdding(true)}
            >
              <UserPlus size={17} /> Apuntar a alguien
            </button>
            <p className="rule-note">
              Quien no ha jugado todavía pasa delante. Después, los ganadores se
              quedan y los perdedores van al final. Si esperaron lo mismo, entra
              primero quien haya jugado menos hoy; solo se sortea si sigue el
              empate.
            </p>
          </section>
        </>
      )}
      <div className="live-extras">
        {session && (
          <button
            className="secondary session-trigger"
            onClick={() => setShowStats(true)}
          >
            <BarChart3 size={17} /> Mi sesión actual
          </button>
        )}
        {onTablet && (
          <button className="secondary live-tablet-link" onClick={onTablet}>
            <Tablet size={17} /> Modo tablet de pared
          </button>
        )}
      </div>
      {canClose && (
        <button
          className="text-button live-close"
          disabled={busy || !online}
          onClick={() => setClosing(true)}
        >
          Cerrar sesión del día
        </button>
      )}

      {adding && (
        <Modal title="Apuntar a alguien" onClose={() => setAdding(false)}>
          <p className="rule-note">
            Apunta a quien no lleve el móvil. Quien aún no ha jugado tiene
            prioridad.
          </p>
          <PlayerPicker
            players={eligible}
            disabled={busy || !online}
            onPick={(id) => void run("join", { players: [id] })}
          />
        </Modal>
      )}

      {sorting && state?.court && (
        <Modal title="Resultado guardado" onClose={() => setSorting(null)}>
          <p className="rule-note">
            Partida guardada. Acaban de entrar en {teamNames[sorting]}: déjalo
            como está o cámbialos de puesto.
          </p>
          <div className={`live-side ${sorting}`}>
            <h3>{teamNames[sorting]}</h3>
            {posts.map((post) => (
              <div key={post} className="live-slot">
                <small>{postNames[post]}</small>
                <strong>{named(state.court![sorting][post].id)?.name}</strong>
              </div>
            ))}
          </div>
          <div className="live-sort-actions">
            <button
              className="secondary"
              disabled={busy || !online || !canRun}
              onClick={() =>
                void run("assign", {
                  team: sorting,
                  defender: state.court![sorting].forward.id,
                  forward: state.court![sorting].defender.id,
                })
              }
            >
              <ArrowLeftRight size={17} /> Intercambiar puestos
            </button>
            <button className="secondary" onClick={() => setSorting(null)}>
              Así está bien
            </button>
          </div>
          {canClose && (
            <button
              className="text-button live-close"
              disabled={busy || !online}
              onClick={() => {
                setSorting(null);
                setClosing(true);
              }}
            >
              Cerrar sesión del día
            </button>
          )}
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
          target={state?.target ?? activeSeason?.target ?? 3}
          onStart={async (lineup, { bestOf, goals, isFinal }) => {
            // Goals first (a session setting), then the start itself.
            if (goals !== (state?.target ?? activeSeason?.target ?? 3))
              await run("target", { goals });
            await run("start", {
              lineup,
              ...(bestOf ? { series: { best_of: bestOf } } : {}),
              ...(isFinal ? { is_final: true } : {}),
            });
          }}
        />
      )}

      {targeting && (
        <Modal
          title="Objetivo de goles"
          onClose={() => {
            if (!busy) setTargeting(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (
                Number.isInteger(draftTarget) &&
                draftTarget >= 1 &&
                draftTarget <= 99
              )
                void run("target", { goals: draftTarget });
            }}
          >
            <p>
              Se aplica a esta sesión y a las siguientes partidas del día. Si
              hay apuestas abiertas, se devolverán al cambiarlo.
            </p>
            <div className="filter-pills goal-target-options">
              {[2, 3, 4, 5, 6, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={draftTarget === n}
                  onClick={() => setDraftTarget(n)}
                >
                  {n} goles
                </button>
              ))}
            </div>
            <label className="field">
              Otro objetivo
              <input
                aria-label="Goles para ganar"
                type="number"
                required
                min="1"
                max="99"
                value={draftTarget}
                onChange={(e) => setDraftTarget(Number(e.target.value))}
              />
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button
              className="primary full"
              disabled={
                busy ||
                !online ||
                !Number.isInteger(draftTarget) ||
                draftTarget < 1 ||
                draftTarget > 99 ||
                draftTarget === (state?.target ?? activeSeason?.target ?? 3)
              }
            >
              Guardar objetivo
            </button>
          </form>
        </Modal>
      )}
      {showStats && session && (
        <Modal title="Mi sesión actual" onClose={() => setShowStats(false)}>
          <SessionStats
            session={session}
            data={data}
            me={me}
            mmr={mmr}
            mmrPenalties={mmrPenalties}
            live
          />
        </Modal>
      )}

      {closing && (
        <Modal title="Cerrar sesión" onClose={() => setClosing(false)}>
          <p>
            Se vacían la pista y la cola. Las partidas guardadas se conservan en
            la clasificación.
          </p>
          <div className="modal-actions">
            <button className="text-button" onClick={() => setClosing(false)}>
              Seguir jugando
            </button>
            <button
              className="primary"
              disabled={busy || !online}
              onClick={() => void run("close", {})}
            >
              Cerrar sesión
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

/**
 * Random source for the opening lineup. End-to-end tests set
 * `window.__futableArrivalLineup` to keep arrival order and stay deterministic.
 */
const lineupRandom = () =>
  (window as { __futableArrivalLineup?: boolean }).__futableArrivalLineup
    ? () => 0
    : Math.random;

/** How the next match is played: normal (winner stays) or a best-of series. */
export interface StartOptions {
  /** 3, 5 or 7 for «al mejor de N»; null = normal match with the queue. */
  bestOf: number | null;
  /** Goals to win each game (the session's setting, migration 010). */
  goals: number;
  isFinal?: boolean;
}

export function StartEditor({
  queue,
  players,
  busy,
  onClose,
  onStart,
  target = 3,
  competition,
  canFinal = false,
}: {
  queue: Waiting[];
  players: Player[];
  busy: boolean;
  onClose: () => void;
  onStart: (lineup: Lineup, options: StartOptions) => void;
  /** Goals to win right now, preselected. */
  target?: number;
  competition?: import("../domain/types").Season;
  canFinal?: boolean;
}) {
  const [isFinal, setIsFinal] = useState(false);
  const tennisAllowed =
    !competition?.rating_epoch || competition.competition_kind === "cup";
  const [bestOf, setBestOf] = useState<number | null>(null);
  const [goals, setGoals] = useState(target);
  // The first four waiting are split into random pairs, with the posts they
  // agreed while waiting; tapping two posts swaps whoever stands in them.
  const [slots, setSlots] = useState<string[]>(() => {
    const proposed = proposedLineup(queue, lineupRandom());
    return [
      proposed.red.defender,
      proposed.red.forward,
      proposed.blue.defender,
      proposed.blue.forward,
    ];
  });
  const [picked, setPicked] = useState<number | null>(null);
  const named = (id: string) => players.find((p) => p.id === id);
  const tapSlot = (index: number) => {
    if (picked === null) return setPicked(index);
    setSlots((current) => {
      const next = [...current];
      [next[picked], next[index]] = [next[index], next[picked]];
      return next;
    });
    setPicked(null);
  };
  const ready = new Set(slots).size === 4 && slots.every(Boolean);
  const reshuffle = () => {
    const proposed = proposedLineup(queue, lineupRandom());
    setSlots([
      proposed.red.defender,
      proposed.red.forward,
      proposed.blue.defender,
      proposed.blue.forward,
    ]);
    setPicked(null);
  };
  const goalChoices = Array.from(new Set([2, 3, 4, 5, 6, 7, 10, target])).sort(
    (a, b) => a - b,
  );
  return (
    <Modal title="Empezar partida" onClose={onClose}>
      <p className="rule-note">
        Parejas al azar entre los cuatro primeros de la cola. Toca dos puestos
        para intercambiarlos.{" "}
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={reshuffle}
        >
          Sortear otra vez
        </button>
      </p>
      {competition?.competition_kind === "cup" && canFinal && (
        <label className="competition-final-toggle">
          <input
            type="checkbox"
            checked={isFinal}
            onChange={(e) => setIsFinal(e.target.checked)}
          />
          Este encuentro es la final de Copa
        </label>
      )}
      <div className="live-pitch">
        {shown.map((team) => (
          <div key={team} className={`live-side ${team}`}>
            <h3>{teamNames[team]}</h3>
            {slotOrder.map((slot, index) =>
              slot.team !== team ? null : (
                <button
                  key={slot.post}
                  type="button"
                  className={`live-slot ${picked === index ? "picked" : ""}`}
                  aria-label={`${teamNames[team]} · ${postNames[slot.post]}`}
                  aria-pressed={picked === index}
                  disabled={busy}
                  onClick={() => tapSlot(index)}
                >
                  <small>{postNames[slot.post]}</small>
                  <strong>{named(slots[index])?.name || "Libre"}</strong>
                </button>
              ),
            )}
          </div>
        ))}
      </div>
      {isFinal && (
        <div className="competition-finalists">
          {slots.map((id, index) => (
            <label key={index}>
              {index < 2 ? "Madrid" : "Barça"} ·{" "}
              {index % 2 ? "Delantero" : "Defensa"}
              <select
                value={id}
                onChange={(e) =>
                  setSlots((s) =>
                    s.map((p, i) => (i === index ? e.target.value : p)),
                  )
                }
              >
                {queue.map((p) => (
                  <option key={p.id} value={p.id}>
                    {named(p.id)?.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      <div className="start-options">
        <div role="group" aria-label="Modo de juego">
          <span className="eyebrow">Modo</span>
          <div className="start-chips">
            {[null, ...(tennisAllowed ? SERIES_LENGTHS : [])].map((n) => (
              <button
                key={n ?? "normal"}
                type="button"
                className={bestOf === n ? "selected" : ""}
                aria-pressed={bestOf === n}
                disabled={busy}
                onClick={() => setBestOf(n)}
              >
                {n ? `Al mejor de ${n}` : "Normal"}
              </button>
            ))}
          </div>
        </div>
        <div role="group" aria-label="Goles por partida">
          <span className="eyebrow">Goles por partida</span>
          <div className="start-chips">
            {goalChoices.map((n) => (
              <button
                key={n}
                type="button"
                className={goals === n ? "selected" : ""}
                aria-pressed={goals === n}
                disabled={busy}
                onClick={() => setGoals(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        <p className="rule-note">
          {bestOf
            ? `Juegan estos cuatro hasta que una pareja gane ${seriesToWin(bestOf)} partidas, a ${goals} goles cada una. Cada partida cuenta en la clasificación; al acabar, los cuatro vuelven a la cola.`
            : `Partida a ${goals} goles. El ganador se queda y los perdedores vuelven a la cola.`}
        </p>
      </div>
      <div className="modal-actions">
        <button className="text-button" onClick={onClose}>
          Cancelar
        </button>
        <button
          className="primary"
          disabled={!ready || busy}
          onClick={() =>
            onStart(
              {
                red: { defender: slots[0], forward: slots[1] },
                blue: { defender: slots[2], forward: slots[3] },
              },
              { bestOf, goals, isFinal },
            )
          }
        >
          {bestOf ? `Empezar serie (al mejor de ${bestOf})` : "Empezar"}
        </button>
      </div>
    </Modal>
  );
}

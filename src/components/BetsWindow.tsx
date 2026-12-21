import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Ban,
  ChevronDown,
  Coins,
  Dices,
  Swords,
  Ticket as TicketIcon,
  Trash2,
} from "lucide-react";
import {
  canStake,
  combinedOdds,
  scoreOdds,
  scorerOdds,
  ticketReturn,
  type Selection,
} from "../domain/bet-markets";
import type { CoinMarket, CoinTicket } from "../domain/coins";
import { teamNames } from "../domain/teams";
import type { Player, Snapshot, Team } from "../domain/types";
import { Avatar, Modal } from "./ui";
import { SpinOverlay } from "./SpinOverlay";
import "../bets.css";

const sides = ["red", "blue"] as const;
const QUICK = [5, 15, 25];
/** Los seis premios de la ruleta, los mismos que reparte el servidor. */
const PRIZES = [1, 2, 3, 5, 10, 25];

/** Marcadores en los que gana el equipo elegido: del objetivo hacia abajo. */
const scoresFor = (target: number) =>
  Array.from({ length: target }, (_, i) => ({ win: target, lose: i }));

/** «1+ gol», «2+ goles»: la línea L se gana marcando L o más. */
const lineLabel = (line: number) => `${line}+ ${line === 1 ? "gol" : "goles"}`;

/**
 * La pestaña de apuestas. Orden pensado para el móvil y para quien entra con
 * una partida a punto de empezar:
 *   1. de qué competición son los coins y cuántos tienes (o cómo conseguirlos);
 *   2. la partida abierta y sus opciones, de la más sencilla a la más fina;
 *   3. una barra fija con el boleto: lo que te juegas y lo que ganas, siempre
 *      a la vista sin bajar hasta el final;
 *   4. tus boletos, la ruleta y el autoveto.
 * El marcador exacto sustituye al ganador, porque ya lo incluye.
 */
export function BetsWindow({
  data,
  market,
  snapshot,
  maxStake,
  busy,
  error,
  online,
  competition,
  claim,
  onClaim,
  onGoLive,
  playing = false,
  onTicket,
  onSpin,
  onExclude,
}: {
  data: Snapshot;
  market: CoinMarket | null;
  snapshot: {
    balance: number;
    tickets: CoinTicket[];
    spunToday: boolean;
    excluded: boolean;
    /** La ruleta solo abre de lunes a viernes. */
    spinOpen: boolean;
    /** Último giro del historial: su id cambia cuando el servidor lo apunta. */
    lastSpin?: { id: string; amount: number } | null;
  };
  maxStake: number;
  busy: boolean;
  error?: string;
  online: boolean;
  /** Competición de la que son estos coins (Liga y Copa pueden convivir). */
  competition?: { name: string; cup: boolean };
  /** Coins iniciales por recibir, si aún no tienes saldo en esta competición. */
  claim?: number | null;
  onClaim?: () => void;
  onGoLive?: () => void;
  /** Estás en la pista: no puedes apostar en tu propia partida. */
  playing?: boolean;
  onTicket: (legs: Selection[], stake: number, odds: number) => void;
  onSpin: () => void;
  onExclude: () => void;
}) {
  const [winner, setWinner] = useState<Team | null>(null);
  const [score, setScore] = useState<{ win: number; lose: number } | null>(
    null,
  );
  const [scorers, setScorers] = useState<Selection[]>([]);
  const [stake, setStake] = useState(5);
  const [confirmBan, setConfirmBan] = useState(false);
  const [showScorers, setShowScorers] = useState(false);
  const rouletteRef = useRef<HTMLElement>(null);
  // Giro en curso: se recuerda el último giro apuntado para reconocer el nuevo.
  // El premio sale del historial, no de la diferencia de saldo, que puede
  // mezclarse con un premio por victoria que llegue a la vez.
  const [spin, setSpin] = useState<{
    before: string | null;
    prize: number | null;
    error: string;
  } | null>(null);
  const [won, setWon] = useState<number | null>(null);
  const slipRef = useRef<HTMLElement>(null);
  const named = (id: string) => data.players.find((p) => p.id === id);

  const lastSpin = snapshot.lastSpin ?? null;
  useEffect(() => {
    if (!spin || spin.prize != null || spin.error) return;
    if (error && !busy) setSpin({ ...spin, error });
    else if (lastSpin && lastSpin.id !== spin.before)
      setSpin({ ...spin, prize: lastSpin.amount });
  }, [lastSpin, spin, error, busy]);
  // Si la petición ni siquiera sale (otra operación en marcha), no se gira
  // para siempre: se avisa y se puede cerrar.
  const waiting = !!spin && spin.prize == null && !spin.error;
  useEffect(() => {
    if (!waiting) return;
    const late = setTimeout(
      () =>
        setSpin((current) =>
          current && current.prize == null && !current.error
            ? {
                ...current,
                error:
                  "No ha llegado la respuesta. Revisa tu saldo en un momento",
              }
            : current,
        ),
      20000,
    );
    return () => clearTimeout(late);
  }, [waiting]);
  const prizeWon = spin?.prize ?? null;
  const closeSpin = useCallback(() => {
    if (prizeWon != null) setWon(prizeWon);
    setSpin(null);
  }, [prizeWon]);

  const open = !!market && market.status === "open";
  const target = market?.signature.target ?? 3;
  const mine = snapshot.tickets.filter((t) => t.market_id === market?.id);
  const spent = mine.reduce((sum, t) => sum + t.stake, 0);
  const left = Math.max(0, maxStake - spent);

  const oddsOf = (leg: Selection): number => {
    if (leg.kind === "winner") return market?.odds?.[leg.team!] ?? 2;
    if (leg.kind === "score") {
      const quote = market?.odds?.[leg.team!] ?? 2;
      return scoreOdds(data.matches, leg.score!, 1 / quote / 1.08, target);
    }
    return scorerOdds(data.matches, leg.player_id!, leg.line ?? 1);
  };

  // El marcador manda sobre el ganador: si lo eliges, lo sustituye en vez de
  // sumarse, que si no la misma cuota se contaría dos veces.
  const legs: Selection[] = useMemo(() => {
    const head: Selection[] = winner
      ? score
        ? [{ kind: "score", team: winner, score }]
        : [{ kind: "winner", team: winner }]
      : [];
    return [...head, ...scorers];
  }, [winner, score, scorers]);
  const priced = legs.map((l) => ({ leg: l, odds: oddsOf(l) }));
  const total = priced.length ? combinedOdds(priced.map((p) => p.odds)) : 0;
  const problem =
    stake > snapshot.balance
      ? `Solo tienes ${snapshot.balance} coins.`
      : canStake([{ stake: spent }], stake, maxStake);
  const canBet = !busy && online && !problem && legs.length > 0;

  const label = (leg: Selection) =>
    leg.kind === "winner"
      ? `Gana ${teamNames[leg.team!]}`
      : leg.kind === "score"
        ? `${teamNames[leg.team!]} ${leg.score!.win}-${leg.score!.lose}`
        : `${named(leg.player_id!)?.name ?? "Jugador"} marca ${lineLabel(leg.line ?? 1)}`;

  const ticketLabel = (l: CoinTicket["legs"][number]) =>
    l.kind === "winner"
      ? `Gana ${teamNames[l.team as Team]}`
      : l.kind === "score"
        ? `${teamNames[l.team as Team]} ${l.win_goals}-${l.lose_goals}`
        : `${named(l.player_id ?? "")?.name ?? "Jugador"} marca ${lineLabel(l.line ?? 1)}`;

  const courtPlayers = (team: Team): Player[] =>
    (market?.signature[team] ?? []).flatMap((id) => {
      const player = named(id);
      return player ? [player] : [];
    });

  const toggleScorer = (player_id: string, line: number) =>
    setScorers((current) =>
      current.some((s) => s.player_id === player_id && s.line === line)
        ? current.filter((s) => s.player_id !== player_id)
        : [
            ...current.filter((s) => s.player_id !== player_id),
            { kind: "scorer", player_id, line },
          ],
    );

  const place = () => {
    if (!canBet) return;
    onTicket(legs, stake, total);
    setWinner(null);
    setScore(null);
    setScorers([]);
  };

  const roulette = (
    <section
      className="bets-roulette"
      aria-label="Ruleta del día"
      ref={rouletteRef}
    >
      <div className="bets-wheel">
        <div className="bets-wheel-face" aria-hidden="true">
          {PRIZES.map((n, i) => (
            <span key={n} style={{ transform: `rotate(${i * 60 + 30}deg)` }}>
              <b>{n}</b>
            </span>
          ))}
        </div>
        <span className="bets-wheel-pin" aria-hidden="true" />
      </div>
      <div className="bets-roulette-text">
        <h2>
          <Dices size={17} /> Ruleta del día
        </h2>
        <p className="rule-note">
          {snapshot.excluded
            ? "Con el autoveto puesto no gira."
            : !snapshot.spinOpen
              ? "Solo gira de lunes a viernes: el finde descansa."
              : snapshot.spunToday
                ? "Vuelve mañana a por tus coins."
                : "Un giro gratis al día: de 1 a 25 coins."}
        </p>
        <button
          className="secondary bets-spin"
          disabled={
            busy ||
            !online ||
            !!spin ||
            snapshot.spunToday ||
            snapshot.excluded ||
            !snapshot.spinOpen ||
            claim != null
          }
          onClick={() => {
            setWon(null);
            setSpin({ before: lastSpin?.id ?? null, prize: null, error: "" });
            onSpin();
          }}
        >
          {spin
            ? "Girando…"
            : !snapshot.spinOpen
              ? "Cerrada hasta el lunes"
              : snapshot.spunToday
                ? "Ya giraste hoy"
                : "Girar la ruleta"}
        </button>
        {won !== null && (
          <p className="bets-prize" role="status">
            Hoy te ha tocado +{won} coins
          </p>
        )}
        {spin && (
          <SpinOverlay
            prizes={PRIZES}
            prize={spin.prize}
            error={spin.error}
            balance={snapshot.balance}
            onClose={closeSpin}
          />
        )}
      </div>
    </section>
  );

  return (
    <section
      className={`bets ${open && legs.length ? "has-bar" : ""}`}
      aria-label="Apuestas"
    >
      <div className="page-intro bets-intro">
        <h1>
          Apuestas<span>.</span>
        </h1>
        {competition && (
          <p className={`bets-context ${competition.cup ? "is-cup" : ""}`}>
            Coins de {competition.name}
          </p>
        )}
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="bets-wallet">
        <Coins size={20} />
        <div>
          <strong>{snapshot.balance}</strong>
          <small>coins en tu bolsillo</small>
        </div>
        {claim != null ? (
          <button
            className="primary"
            disabled={busy || !online}
            onClick={onClaim}
          >
            Recibir {claim} coins
          </button>
        ) : (
          open &&
          !snapshot.excluded && (
            <p className="bets-wallet-left">
              Puedes apostar <b>{left}</b> más en esta partida
            </p>
          )
        )}
        {!snapshot.excluded &&
          snapshot.spinOpen &&
          !snapshot.spunToday &&
          claim == null && (
            <button
              className="bets-spin-chip"
              onClick={() =>
                rouletteRef.current?.scrollIntoView({
                  behavior: "smooth",
                  block: "center",
                })
              }
            >
              <Dices size={15} /> Giro gratis disponible
            </button>
          )}
      </div>

      {snapshot.excluded ? (
        <div className="bets-banned">
          <Ban size={20} />
          <div>
            <strong>Tienes el autoveto activo</strong>
            <p>
              No puedes apostar ni girar la ruleta. Pide a un administrador que
              te lo levante.
            </p>
          </div>
        </div>
      ) : open && playing ? (
        <div className="bets-closed">
          <Swords size={22} />
          <div>
            <strong>Estás jugando esta partida</strong>
            <p>
              Quien está en la pista no puede apostar en ella. Podrás hacerlo en
              la siguiente desde la grada. ¡Suerte!
            </p>
          </div>
        </div>
      ) : !open ? (
        <div className="bets-closed">
          <Swords size={22} />
          <div>
            <strong>Ahora no hay ninguna partida abierta a apuestas</strong>
            <p>
              Se abren al empezar una partida en directo y se cierran con el
              primer gol. Mientras, puedes girar la ruleta.
            </p>
            {onGoLive && (
              <button className="text-button" onClick={onGoLive}>
                Ver la partida en directo
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <section className="bets-match" aria-label="Partida abierta">
            <p className="bets-match-state">
              <i aria-hidden="true" /> Abiertas hasta el primer gol · a {target}{" "}
              goles
            </p>
            <h2>
              <span className="bets-step" aria-hidden="true">
                1
              </span>
              ¿Quién gana?
            </h2>
            <div className="bets-options bets-winners">
              {sides.map((team) => (
                <button
                  key={team}
                  className={`bets-option bets-winner ${team} ${winner === team ? "picked" : ""}`}
                  aria-pressed={winner === team}
                  onClick={() => {
                    if (winner === team) {
                      setWinner(null);
                      setScore(null);
                    } else {
                      setWinner(team);
                      setScore(null);
                    }
                  }}
                >
                  <span className="bets-winner-team">{teamNames[team]}</span>
                  <span className="bets-winner-players">
                    {courtPlayers(team).map((p) => (
                      <span key={p.id}>
                        <Avatar player={p} size="small" />
                        {p.name}
                      </span>
                    ))}
                  </span>
                  <b>{(market.odds?.[team] ?? 0).toFixed(2)}</b>
                </button>
              ))}
            </div>
          </section>

          {winner && (
            <section className="bets-group">
              <h2>
                <span className="bets-step" aria-hidden="true">
                  2
                </span>
                Afina el marcador
              </h2>
              <p className="rule-note">
                Opcional. Paga más, y sustituye a la apuesta al ganador porque
                ya la incluye.
              </p>
              <div className="bets-options wrap">
                {scoresFor(target).map((s) => {
                  const sel: Selection = {
                    kind: "score",
                    team: winner,
                    score: s,
                  };
                  const picked = score?.win === s.win && score?.lose === s.lose;
                  return (
                    <button
                      key={`${s.win}-${s.lose}`}
                      className={`bets-option ${winner} ${picked ? "picked" : ""}`}
                      aria-pressed={picked}
                      onClick={() => setScore(picked ? null : s)}
                    >
                      <span>
                        {s.win}-{s.lose}
                      </span>
                      <b>{oddsOf(sel).toFixed(2)}</b>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section className="bets-group">
            <button
              className="bets-toggle"
              aria-expanded={showScorers || scorers.length > 0}
              onClick={() => setShowScorers((v) => !v)}
            >
              <span className="bets-step" aria-hidden="true">
                {winner ? 3 : 2}
              </span>
              <span>
                <strong>¿Quién marcará?</strong>
                <small>
                  Opcional · cuántos goles mete como mínimo un jugador
                </small>
              </span>
              <ChevronDown size={18} />
            </button>
            {(showScorers || scorers.length > 0) &&
              sides.map((team) => (
                <div key={team} className={`bets-team ${team}`}>
                  <h3>{teamNames[team]}</h3>
                  {courtPlayers(team).map((player) => (
                    <div className="bets-player" key={player.id}>
                      <span>
                        <Avatar player={player} size="small" />
                        {player.name}
                      </span>
                      <div className="bets-lines">
                        {Array.from({ length: target }, (_, i) => i + 1).map(
                          (line) => {
                            const sel: Selection = {
                              kind: "scorer",
                              player_id: player.id,
                              line,
                            };
                            const picked = scorers.some(
                              (s) =>
                                s.player_id === player.id && s.line === line,
                            );
                            return (
                              <button
                                key={line}
                                className={`bets-line ${picked ? "picked" : ""}`}
                                aria-pressed={picked}
                                aria-label={`${player.name} marca ${lineLabel(line)}, cuota ${oddsOf(sel).toFixed(2)}`}
                                onClick={() => toggleScorer(player.id, line)}
                              >
                                {lineLabel(line)}
                                <b>{oddsOf(sel).toFixed(2)}</b>
                              </button>
                            );
                          },
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
          </section>

          <section className="bets-slip" ref={slipRef} aria-label="Tu boleto">
            <h2>
              <TicketIcon size={17} /> Tu boleto
            </h2>
            {!legs.length ? (
              <p className="muted">
                Toca una cuota para añadirla. Si combinas varias, se
                multiplican: pagan más, pero tienes que acertarlas todas.
              </p>
            ) : (
              <>
                <ul>
                  {priced.map(({ leg, odds }) => (
                    <li key={`${leg.kind}-${leg.player_id ?? leg.team}`}>
                      <span>{label(leg)}</span>
                      <b>{odds.toFixed(2)}</b>
                      <button
                        className="icon-button"
                        aria-label={`Quitar ${label(leg)}`}
                        onClick={() => {
                          if (leg.kind === "scorer")
                            setScorers((c) =>
                              c.filter((s) => s.player_id !== leg.player_id),
                            );
                          else if (leg.kind === "score") setScore(null);
                          else setWinner(null);
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="bets-quick">
                  <label>
                    Otra cantidad
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={Math.max(1, Math.min(left, snapshot.balance))}
                      value={stake}
                      aria-label="Coins a apostar"
                      onChange={(e) => setStake(Number(e.target.value))}
                    />
                  </label>
                </div>
                {problem && <p className="error">{problem}</p>}
              </>
            )}
          </section>

          {legs.length > 0 && (
            <div
              className="bets-bar"
              role="region"
              aria-label="Resumen del boleto"
            >
              <button
                className="bets-bar-summary"
                onClick={() =>
                  slipRef.current?.scrollIntoView({
                    behavior: "smooth",
                    block: "center",
                  })
                }
              >
                <span>
                  {legs.length === 1
                    ? label(legs[0])
                    : `${legs.length} selecciones · cuota ${total.toFixed(2)}`}
                </span>
                <strong>
                  {stake} → ganas {ticketReturn(stake, total)}
                </strong>
              </button>
              <div className="bets-bar-stake" aria-label="Importe">
                {QUICK.map((n) => (
                  <button
                    key={n}
                    className={`bets-chip ${stake === n ? "picked" : ""}`}
                    aria-pressed={stake === n}
                    disabled={n > left || n > snapshot.balance}
                    onClick={() => setStake(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <button className="primary" disabled={!canBet} onClick={place}>
                Apostar {stake} coins
              </button>
            </div>
          )}
        </>
      )}

      {mine.length > 0 && (
        <section className="bets-group">
          <h2>Tus boletos de esta partida</h2>
          <ul className="bets-mine">
            {mine.map((t) => (
              <li key={t.id}>
                <span>
                  {t.legs.map((l, i) => (
                    <small key={i}>{ticketLabel(l)}</small>
                  ))}
                </span>
                <b>
                  {t.stake} → {ticketReturn(t.stake, Number(t.odds))}
                  <small>si aciertas</small>
                </b>
              </li>
            ))}
          </ul>
        </section>
      )}

      {roulette}

      <details className="bets-help">
        <summary>Cómo funcionan las apuestas</summary>
        <ul>
          <li>
            Están abiertas desde que empieza la partida hasta el primer gol.
          </li>
          <li>
            Si combinas varias cuotas en un boleto se multiplican: pagan más,
            pero tienes que acertarlas todas.
          </li>
          <li>Quien está en la pista no puede apostar en su partida.</li>
          <li>La ruleta da un giro gratis al día, de lunes a viernes.</li>
        </ul>
        {!snapshot.excluded && (
          <button
            className="text-button bets-ban"
            onClick={() => setConfirmBan(true)}
          >
            <Ban size={15} /> Autovetarme de las apuestas
          </button>
        )}
      </details>

      {confirmBan && (
        <Modal title="Autovetarte" onClose={() => setConfirmBan(false)}>
          <p>
            Dejarás de poder apostar y de girar la ruleta. Solo un administrador
            puede levantártelo: no podrás deshacerlo tú.
          </p>
          <div className="modal-actions">
            <button
              className="text-button"
              onClick={() => setConfirmBan(false)}
            >
              Mejor no
            </button>
            <button
              className="primary"
              disabled={busy || !online}
              onClick={() => {
                setConfirmBan(false);
                onExclude();
              }}
            >
              Sí, autovetarme
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

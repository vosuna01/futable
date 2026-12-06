import { useEffect, useMemo, useState } from "react";
import { Ban, Coins, Dices, Ticket as TicketIcon, Trash2 } from "lucide-react";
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
import "../bets.css";

const sides = ["red", "blue"] as const;
const QUICK = [5, 15, 25];
/** Los seis premios de la ruleta, los mismos que reparte el servidor. */
const PRIZES = [1, 2, 3, 5, 10, 25];

/** Marcadores en los que gana el equipo elegido: del objetivo hacia abajo. */
const scoresFor = (target: number) =>
  Array.from({ length: target }, (_, i) => ({ win: target, lose: i }));

/**
 * La pestaña de apuestas: ruleta diaria, boleto con varias selecciones y el
 * autoveto. El marcador exacto sustituye al ganador, porque ya lo incluye.
 */
export function BetsWindow({
  data,
  market,
  snapshot,
  maxStake,
  busy,
  error,
  online,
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
  };
  maxStake: number;
  busy: boolean;
  error?: string;
  online: boolean;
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
  // Giro en curso: se guarda el saldo previo para saber cuánto ha tocado.
  const [spin, setSpin] = useState<{ before: number } | null>(null);
  const [won, setWon] = useState<number | null>(null);
  const named = (id: string) => data.players.find((p) => p.id === id);

  // El premio se canta cuando la rueda para, no cuando llega el saldo nuevo.
  useEffect(() => {
    if (!spin) return;
    if (error) {
      setSpin(null);
      return;
    }
    if (snapshot.balance <= spin.before) return;
    const prize = snapshot.balance - spin.before;
    const stop = setTimeout(() => {
      setWon(prize);
      setSpin(null);
    }, 1600);
    return () => clearTimeout(stop);
  }, [snapshot.balance, spin, error]);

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
  const problem = canStake([{ stake: spent }], stake, maxStake);

  const label = (leg: Selection) =>
    leg.kind === "winner"
      ? `Gana ${teamNames[leg.team!]}`
      : leg.kind === "score"
        ? `${teamNames[leg.team!]} ${leg.score!.win}-${leg.score!.lose}`
        : `${named(leg.player_id!)?.name ?? "Jugador"} +${(leg.line ?? 1) - 0.5}`;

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

  return (
    <section className="bets" aria-label="Apuestas">
      <div className="page-intro">
        <h1>
          Apuestas<span>.</span>
        </h1>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="bets-wallet">
        <Coins size={18} />
        <strong>{snapshot.balance}</strong>
        <small>coins</small>
      </div>

      <section className="bets-roulette">
        <div className={`bets-wheel ${spin ? "turning" : ""}`}>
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
          <h3>
            <Dices size={17} /> Ruleta del día
          </h3>
          <p className="rule-note">
            {snapshot.excluded
              ? "Con el autoveto puesto no gira."
              : !snapshot.spinOpen
                ? "Solo gira de lunes a viernes: el finde descansa."
                : snapshot.spunToday
                  ? "Vuelve mañana a por tus coins."
                  : "Un giro al día, de regalo."}
          </p>
          <button
            className="secondary bets-spin"
            disabled={
              busy ||
              !online ||
              !!spin ||
              snapshot.spunToday ||
              snapshot.excluded ||
              !snapshot.spinOpen
            }
            onClick={() => {
              setWon(null);
              setSpin({ before: snapshot.balance });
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
              +{won} coins
            </p>
          )}
        </div>
      </section>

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
      ) : !market || market.status !== "open" ? (
        <p className="muted">
          No hay ninguna partida abierta a apuestas ahora mismo.
        </p>
      ) : (
        <>
          <section className="bets-group">
            <h3>1 · ¿Quién gana?</h3>
            <div className="bets-options">
              {sides.map((team) => (
                <button
                  key={team}
                  className={`bets-option ${team} ${winner === team ? "picked" : ""}`}
                  onClick={() => {
                    setWinner(team);
                    setScore(null);
                  }}
                >
                  <span>{teamNames[team]}</span>
                  <b>{(market.odds?.[team] ?? 0).toFixed(2)}</b>
                </button>
              ))}
            </div>
          </section>

          {winner && (
            <section className="bets-group">
              <h3>2 · Marcador exacto (opcional)</h3>
              <p className="rule-note">
                Sustituye a la apuesta al ganador, porque ya lo incluye.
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
            <h3>3 · Goles de un jugador (opcional)</h3>
            {sides.map((team) => (
              <div key={team} className={`bets-team ${team}`}>
                <h4>{teamNames[team]}</h4>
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
                            (s) => s.player_id === player.id && s.line === line,
                          );
                          return (
                            <button
                              key={line}
                              className={`bets-line ${picked ? "picked" : ""}`}
                              onClick={() => toggleScorer(player.id, line)}
                            >
                              +{line - 0.5}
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

          <section className="bets-slip">
            <h3>
              <TicketIcon size={17} /> Tu boleto
            </h3>
            {!legs.length ? (
              <p className="muted">
                Elige al menos una opción. Si combinas varias, las cuotas se
                multiplican.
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
                  {QUICK.map((n) => (
                    <button
                      key={n}
                      className={`bets-chip ${stake === n ? "picked" : ""}`}
                      disabled={n > left}
                      onClick={() => setStake(n)}
                    >
                      {n}
                    </button>
                  ))}
                  <label>
                    Coins
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, left)}
                      value={stake}
                      aria-label="Coins a apostar"
                      onChange={(e) => setStake(Number(e.target.value))}
                    />
                  </label>
                  <div className="bets-total">
                    <span>Cuota {total.toFixed(2)}</span>
                    <strong>Ganas {ticketReturn(stake, total)}</strong>
                  </div>
                </div>
                {problem && <p className="error">{problem}</p>}
                <p className="rule-note">
                  Te quedan {left} de los {maxStake} coins de esta partida.
                </p>
                <button
                  className="primary"
                  disabled={busy || !online || !!problem || !legs.length}
                  onClick={() => {
                    onTicket(legs, stake, total);
                    setWinner(null);
                    setScore(null);
                    setScorers([]);
                  }}
                >
                  Apostar {stake} coins
                </button>
              </>
            )}
          </section>
        </>
      )}

      {mine.length > 0 && (
        <section className="bets-group">
          <h3>Tus boletos de esta partida</h3>
          <ul className="bets-mine">
            {mine.map((t) => (
              <li key={t.id}>
                <span>
                  {t.legs.map((l, i) => (
                    <small key={i}>
                      {l.kind === "winner"
                        ? `Gana ${teamNames[l.team as Team]}`
                        : l.kind === "score"
                          ? `${teamNames[l.team as Team]} ${l.win_goals}-${l.lose_goals}`
                          : `${named(l.player_id ?? "")?.name ?? "Jugador"} +${(l.line ?? 1) - 0.5}`}
                    </small>
                  ))}
                </span>
                <b>
                  {t.stake} × {Number(t.odds).toFixed(2)}
                </b>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!snapshot.excluded && (
        <button
          className="text-button bets-ban"
          onClick={() => setConfirmBan(true)}
        >
          <Ban size={15} /> Autovetarme de las apuestas
        </button>
      )}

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

/**
 * Estado del marcador físico (ESP32) visto desde la tablet.
 *
 * La placa manda un latido cada 4-5 s por Realtime Broadcast. No se guarda en la
 * base de datos: si la tablet se recarga, espera al siguiente latido antes de
 * decir nada, para no dar por caído un marcador que sí funciona.
 */
export const BEAT_MS = 5000;
/** Tres latidos perdidos: ya no es un tropiezo de la red. */
export const LOST_MS = 15000;
/** Sin ningún latido desde que se abrió la tablet en este tiempo. */
export const UNSEEN_MS = 20000;

export type ScoreboardBeat = {
  at: number;
  fw?: string;
  rssi?: number;
  uptime?: number;
  pending?: number;
  heap?: number;
  err?: string;
  /** ms desde la pulsación hasta la respuesta del último gol (firmware ≥ 2026-12-17). */
  lat?: number;
  /** s desde la última lectura correcta de la partida (-1: ninguna aún). */
  poll?: number;
  /** Peticiones sin respuesta (timeout o red) desde el arranque. */
  fails?: number;
  /** Cortes de WiFi desde el arranque. */
  drops?: number;
};

export type ScoreboardStatus =
  | { kind: "waiting" }
  | { kind: "unseen" }
  | { kind: "online"; beat: ScoreboardBeat; weak: boolean; slow: boolean }
  | { kind: "lost"; beat: ScoreboardBeat };

/** Por debajo de −75 dBm el ESP32 empieza a perder peticiones. */
export const WEAK_RSSI = -75;
/** Un gol que tarda más de esto en llegar a la web ya se nota en la mesa. */
export const SLOW_GOAL_MS = 2000;
/** La placa lee la partida cada 2 s: más de esto es que se ha quedado atrás. */
export const STALE_POLL_S = 10;

export function scoreboardStatus(
  beat: ScoreboardBeat | null,
  openedAt: number,
  now: number,
): ScoreboardStatus {
  if (!beat)
    return now - openedAt < UNSEEN_MS
      ? { kind: "waiting" }
      : { kind: "unseen" };
  if (now - beat.at > LOST_MS) return { kind: "lost", beat };
  return {
    kind: "online",
    beat,
    weak: typeof beat.rssi === "number" && beat.rssi < WEAK_RSSI,
    slow:
      (beat.lat ?? 0) > SLOW_GOAL_MS ||
      (typeof beat.poll === "number" && beat.poll > STALE_POLL_S),
  };
}

/** Lee el payload del latido sin fiarse de su forma: el canal es público. */
export function parseBeat(payload: unknown, at: number): ScoreboardBeat | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const num = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) ? v : undefined;
  const str = (v: unknown) =>
    typeof v === "string" ? v.slice(0, 64) : undefined;
  return {
    at,
    fw: str(p.fw),
    rssi: num(p.rssi),
    uptime: num(p.uptime),
    pending: num(p.pending),
    heap: num(p.heap),
    err: str(p.err) || undefined,
    lat: num(p.lat),
    poll: num(p.poll),
    fails: num(p.fails),
    drops: num(p.drops),
  };
}

export function formatUptime(seconds: number) {
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 24
    ? `${h} h ${m % 60} min`
    : `${Math.floor(h / 24)} d ${h % 24} h`;
}

/** «0,4 s» o «850 ms» para la latencia de un gol. */
export function formatLatency(ms: number) {
  return ms < 1000
    ? `${Math.round(ms)} ms`
    : `${(ms / 1000).toLocaleString("es-ES", { maximumFractionDigits: 1 })} s`;
}

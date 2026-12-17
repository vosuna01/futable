import { useState } from "react";
import { Cpu } from "lucide-react";
import {
  formatLatency,
  formatUptime,
  type ScoreboardStatus,
} from "../domain/scoreboard-status";

const time = (at: number) =>
  new Date(at).toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  });

/** Chip de la barra de la tablet: ¿está vivo el marcador de botones? */
export function ScoreboardChip({ status }: { status: ScoreboardStatus }) {
  const [open, setOpen] = useState(false);
  const { label, tone } =
    status.kind === "online"
      ? {
          label: status.weak
            ? "Marcador · WiFi débil"
            : status.slow
              ? "Marcador · va lento"
              : "Marcador conectado",
          tone: status.weak || status.slow ? "weak" : "ok",
        }
      : status.kind === "lost"
        ? {
            label: `Marcador sin señal desde ${time(status.beat.at)}`,
            tone: "lost",
          }
        : status.kind === "unseen"
          ? { label: "Marcador no detectado", tone: "off" }
          : { label: "Buscando marcador…", tone: "off" };
  const beat =
    status.kind === "online" || status.kind === "lost" ? status.beat : null;
  return (
    <span className="scoreboard-chip-wrap">
      <button
        className={`scoreboard-chip ${tone}`}
        aria-expanded={open}
        aria-label={`${label}. Ver detalles`}
        onClick={() => setOpen((o) => !o)}
      >
        <Cpu size={18} />
        <i />
        {label}
      </button>
      {open && (
        <span className="scoreboard-detail" role="status">
          {beat ? (
            <>
              <span>Último aviso: {time(beat.at)}</span>
              {beat.rssi !== undefined && <span>WiFi: {beat.rssi} dBm</span>}
              {beat.uptime !== undefined && (
                <span>Encendido: {formatUptime(beat.uptime)}</span>
              )}
              {!!beat.pending && <span>Goles por enviar: {beat.pending}</span>}
              {!!beat.lat && (
                <span>Último gol enviado en {formatLatency(beat.lat)}</span>
              )}
              {beat.poll !== undefined && beat.poll >= 0 && (
                <span>Partida leída hace {beat.poll} s</span>
              )}
              {!!beat.drops && <span>Cortes de WiFi: {beat.drops}</span>}
              {!!beat.fails && (
                <span>Peticiones sin respuesta: {beat.fails}</span>
              )}
              {beat.fw && <span>Firmware: {beat.fw}</span>}
              {beat.err && <span>Aviso: {beat.err}</span>}
            </>
          ) : (
            <span>
              La tablet funciona igual sin la placa. Si la usáis, comprobad que
              está encendida y con WiFi.
            </span>
          )}
        </span>
      )}
    </span>
  );
}

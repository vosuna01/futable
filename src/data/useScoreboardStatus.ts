import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import {
  parseBeat,
  scoreboardStatus,
  type ScoreboardBeat,
  type ScoreboardStatus,
} from "../domain/scoreboard-status";

/**
 * Escucha los latidos del marcador ESP32 (Realtime Broadcast, canal
 * `scoreboard:<liga>`). Solo lectura: no toca la base de datos ni el directo,
 * así que si el canal falla la tablet sigue funcionando igual que antes.
 * En demostración no hay placa: devuelve null y no se muestra nada.
 */
export function useScoreboardStatus(
  leagueId: string | undefined,
  demo: boolean,
): ScoreboardStatus | null {
  const [beat, setBeat] = useState<ScoreboardBeat | null>(null);
  const [openedAt, setOpenedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const enabled = !demo && !!leagueId && !!supabase;

  useEffect(() => {
    setBeat(null);
    setOpenedAt(Date.now());
    if (!enabled || !supabase || !leagueId) return;
    const client = supabase;
    const channel = client
      .channel(`scoreboard:${leagueId}`)
      .on("broadcast", { event: "heartbeat" }, ({ payload }) => {
        const next = parseBeat(payload, Date.now());
        if (next) setBeat(next);
      })
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [enabled, leagueId]);

  // Reloj propio para que «sin señal» aparezca aunque no llegue nada.
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [enabled]);

  return enabled ? scoreboardStatus(beat, openedAt, now) : null;
}

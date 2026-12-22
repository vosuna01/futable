import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../data/supabase";
import { latestClosedLeague } from "../domain/competitions";
import type { Honours, Wallet } from "../domain/coins";
import type { Snapshot } from "../domain/types";
import { SeasonCeremony } from "./SeasonCeremony";

const recapVersion = 2;
/** Mientras se publican los premios, cada cuánto se vuelven a pedir. */
const HONOURS_POLL_MS = 15_000;
const RECENT_MS = 3 * 86_400_000;

/**
 * La temporada cerrada cuya ceremonia se puede ver. Vive aquí para que el club
 * sepa en qué temporada ofrecer el enlace, sin repetir la misma criba.
 */
export function premiereSeason(data: Snapshot, user: string) {
  const old = latestClosedLeague(data);
  return old && data.players.some((p) => p.account_id === user)
    ? old
    : undefined;
}

export function SeasonPremiere({
  data,
  user,
  honours,
  standings,
  refreshHonours,
  onShop,
  onHonours,
  replay = 0,
  onOpenChange,
}: {
  data: Snapshot;
  user: string;
  honours: Honours[] | undefined;
  /** Coins de la temporada cerrada, si son las que hay cargadas. */
  standings?: Wallet[];
  refreshHonours?: () => Promise<void>;
  onShop: () => void;
  onHonours: () => void;
  /** Sube de uno en uno cuando alguien pide verlo de nuevo desde el club. */
  replay?: number;
  /** Mientras está abierto, App aplaza las Novedades para no apilar ventanas. */
  onOpenChange?: (open: boolean) => void;
}) {
  const old = useMemo(() => premiereSeason(data, user), [data, user]);
  const me = data.players.find((p) => p.account_id === user);
  const [open, setOpen] = useState(false);
  const awards = useMemo(
    () => honours?.find((h) => h.season_id === old?.id)?.awards ?? [],
    [honours, old?.id],
  );
  const published = awards.length > 0;
  const recent =
    !!old?.ends_at &&
    Date.now() - new Date(`${old.ends_at}T12:00:00Z`).getTime() < RECENT_MS;
  // Entre cerrar y publicar hay unos segundos: nadie debe ver una ceremonia sin
  // premios ni gastar en ella su única apertura automática.
  const ready = published || (!!honours && !recent);
  const waiting = !!old && recent && !published;
  const refresh = useRef(refreshHonours);
  refresh.current = refreshHonours;
  useEffect(() => {
    if (!waiting) return;
    const ask = () => {
      if (navigator.onLine && document.visibilityState === "visible")
        void refresh.current?.();
    };
    ask();
    const timer = setInterval(ask, HONOURS_POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, old?.id]);
  useEffect(() => {
    let alive = true;
    if (!old || !ready || !supabase || !user) return;
    void supabase
      .from("season_recap_seen")
      .select("version")
      .eq("user_id", user)
      .eq("season_id", old.id)
      .eq("version", recapVersion)
      .then((r) => {
        if (alive && !r.error && !r.data?.length) setOpen(true);
      });
    return () => {
      alive = false;
    };
  }, [old?.id, ready, user]);
  async function dismiss() {
    setOpen(false);
    if (supabase && old && user) {
      const r = await supabase
        .from("season_recap_seen")
        .insert({ user_id: user, season_id: old.id, version: recapVersion });
      if (r.error && r.error.code !== "23505")
        console.warn(
          "El resumen seguirá disponible al volver a abrir la aplicación.",
        );
    }
  }
  useEffect(() => {
    onOpenChange?.(open);
    return () => onOpenChange?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // El enlace vive en Club · Temporadas: aquí solo se escucha la petición.
  const asked = useRef(replay);
  useEffect(() => {
    if (replay === asked.current) return;
    asked.current = replay;
    setOpen(true);
  }, [replay]);
  if (!open || !old || !me) return null;
  return (
    <SeasonCeremony
      data={data}
      season={old}
      awards={awards}
      me={me}
      coins={
        standings?.length
          ? Math.max(...standings.map((w) => w.score ?? w.balance))
          : undefined
      }
      onClose={() => void dismiss()}
      onShop={onShop}
      onHonours={onHonours}
    />
  );
}

import { useCallback, useEffect, useState } from "react";
import type { Audit, Snapshot } from "../domain/types";
import { supabase } from "./supabase";

/**
 * Auditoría bajo demanda: solo se descarga al abrir Administración y tras cada
 * operación de administrador. Antes viajaba en cada snapshot de la liga
 * (~560 KB por consulta) aunque casi nunca se mirase.
 *
 * En la demostración, o si el servidor aún no tiene league_audit, se usa la
 * que trae el propio snapshot.
 */
export function useAudit(data: Snapshot, demo: boolean) {
  const [audit, setAudit] = useState<Audit[]>(data.audit ?? []);
  const leagueId = data.league.id,
    fromSnapshot = data.audit;
  const reload = useCallback(async () => {
    if (demo || !supabase) return;
    const { data: rows, error } = await supabase.rpc("league_audit", {
      p_league: leagueId,
    });
    if (!error) setAudit((rows ?? []) as Audit[]);
  }, [demo, leagueId]);
  useEffect(() => {
    void reload();
  }, [reload]);
  // Snapshot completo (demo o servidor sin la migración): la auditoría ya viene.
  useEffect(() => {
    if (fromSnapshot?.length) setAudit(fromSnapshot);
  }, [fromSnapshot]);
  return { audit, reload };
}

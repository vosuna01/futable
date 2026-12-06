import { useEffect, useMemo, useRef } from "react";

/**
 * Junta en una sola llamada los avisos que llegan de golpe.
 *
 * Con media oficina conectada, cada gol o cada compra dispara un evento de
 * Realtime en todas las pestañas abiertas y todas piden el resumen entero a la
 * vez. Esperar un momento y pedirlo una sola vez deja la base de datos libre
 * para lo que de verdad corre prisa: apuntar el gol siguiente.
 */
export function useCoalesced(run: () => void, wait: number) {
  const latest = useRef(run);
  latest.current = run;
  const timer = useRef<number | null>(null);
  const fire = useMemo(
    () => () => {
      if (timer.current !== null) return;
      timer.current = window.setTimeout(() => {
        timer.current = null;
        latest.current();
      }, wait);
    },
    [wait],
  );
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );
  return fire;
}

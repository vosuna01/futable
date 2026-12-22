/** Hora de Madrid a la que se cierra la temporada en su último día. */
export const SEASON_CLOSING_HOUR = 15;
/** La temporada termina su último día a las 15:00, hora de Madrid. */
export function seasonDeadline(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const hour = String(SEASON_CLOSING_HOUR).padStart(2, "0");
  const wall = new Date(`${date}T${hour}:00:00Z`);
  if (
    !Number.isFinite(wall.getTime()) ||
    wall.toISOString().slice(0, 10) !== date
  )
    return NaN;
  // Madrid va una o dos horas por delante de UTC: el desfase se lee ese día a
  // esa hora (lejos del cambio de las 02:00/03:00), no del reloj del equipo.
  const offset =
    Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Madrid",
        hour: "2-digit",
        hourCycle: "h23",
      }).format(wall),
    ) - SEASON_CLOSING_HOUR;
  return wall.getTime() - offset * 3_600_000;
}
export function countdownParts(deadline: number, now: number) {
  const total = Math.max(0, Math.ceil((deadline - now) / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor(total / 3600) % 24,
    minutes: Math.floor(total / 60) % 60,
    seconds: total % 60,
    finished: total === 0,
  };
}

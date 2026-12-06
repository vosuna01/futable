/**
 * «Novedades» que se enseñan una vez después de pulsar «Actualizar
 * aplicación». En cada publicación con cambios visibles: cambia `id` y
 * reescribe los puntos (máximo 5-6, que se lean en menos de un minuto).
 */
export const WHATS_NEW = {
  id: "2026-12-07-ruleta",
  title: "Novedades de FutABLE",
  items: [
    {
      icon: "🎡",
      title: "La ruleta, con rueda",
      text: "El giro diario se ve girar y te canta el premio. Solo abre de lunes a viernes.",
    },
    {
      icon: "🎟️",
      title: "Apuestas, en su pestaña",
      text: "Ganador, marcador exacto y goles de un jugador, combinables con las cuotas multiplicadas. Siguen siendo 25 coins por partida.",
    },
    {
      icon: "🛡️",
      title: "Autoveto",
      text: "Si quieres, te cierras las apuestas y la ruleta. Solo un administrador puede levantarlo.",
    },
    {
      icon: "🏅",
      title: "El MMR manda",
      text: "Fuera la clasificación por porcentaje: el MMR abre todas las tablas, con el mismo diseño.",
    },
    {
      icon: "🗓️",
      title: "Menos vueltas por la app",
      text: "Jugadores pasa debajo de Clasificaciones y el historial de temporadas vive en el Club, con su cierre e intro.",
    },
    {
      icon: "📶",
      title: "Aguanta con todos dentro",
      text: "Con media oficina dentro ya no se atasca ni se queda colgada: apuntar los goles manda sobre lo demás.",
    },
  ],
} as const;

const UPDATED_KEY = "futable:updated";
const SEEN_KEY = "futable:whats-new-seen";

type Storage = Pick<
  globalThis.Storage,
  "getItem" | "setItem" | "removeItem" | "key" | "length"
>;
const store = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** Se llama justo antes de activar la versión nueva. */
export function markUpdating(storage: Storage | null = store()) {
  try {
    storage?.setItem(UPDATED_KEY, "1");
  } catch {
    // Sin almacenamiento la actualización sigue; solo no habrá novedades.
  }
}

/** Quien ya usaba la app tiene una sesión de Supabase guardada. */
function hasUsedApp(storage: Storage) {
  for (let i = 0; i < storage.length; i++)
    if (/^sb-.+-auth-token$/.test(storage.key(i) ?? "")) return true;
  return false;
}

/**
 * ¿Hay que enseñar las novedades? Si estas notas no se han visto y quien abre
 * la app ya la usaba: tras pulsar «Actualizar» o al abrir una versión nueva
 * (la PWA también se actualiza sola al cerrarla y volverla a abrir). Una
 * visita nueva no las ve: se dan por vistas.
 */
export function shouldShowWhatsNew(storage: Storage | null = store()) {
  try {
    if (!storage) return false;
    if (storage.getItem(SEEN_KEY) === WHATS_NEW.id) {
      storage.removeItem(UPDATED_KEY);
      return false;
    }
    if (storage.getItem(UPDATED_KEY) === "1" || hasUsedApp(storage))
      return true;
    storage.setItem(SEEN_KEY, WHATS_NEW.id);
    return false;
  } catch {
    return false;
  }
}

export function markWhatsNewSeen(storage: Storage | null = store()) {
  try {
    storage?.setItem(SEEN_KEY, WHATS_NEW.id);
    storage?.removeItem(UPDATED_KEY);
  } catch {
    // Nada que hacer: se volvería a mostrar en la próxima actualización.
  }
}

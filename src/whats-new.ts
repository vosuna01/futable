/**
 * «Novedades» que se enseñan una vez después de pulsar «Actualizar
 * aplicación». En cada publicación con cambios visibles: cambia `id` y
 * reescribe los puntos (máximo 5-6, que se lean en menos de un minuto).
 */
export const WHATS_NEW = {
  id: "2026-12-13-tienda-y-muneco",
  title: "Novedades de FutABLE",
  items: [
    {
      icon: "🛍️",
      title: "La tienda va al grano",
      text: "El catálogo aparece primero y los efectos de luz se ven bien. Cara, pelo y equipación están en «Mi muñeco», y tu figura brilla y proyecta sombra.",
    },
    {
      icon: "🔌",
      title: "La tablet sabe si el marcador de botones está vivo",
      text: "Arriba verás «Marcador conectado» o desde qué hora no da señal. Tócalo para ver el WiFi de la placa y si le quedan goles por enviar.",
    },
    {
      icon: "⚡",
      title: "Una conexión cortada ya no te deja esperando",
      text: "Si una respuesta se queda a medias, la app avisa y libera los controles a los 15 segundos. Puedes reintentar el mismo gol sin anotarlo dos veces.",
    },
    {
      icon: "🏆",
      title: "Una Copa, una final, dos campeones",
      text: "Activa la Copa, jugad las previas y preparad la final a 0–0. El trofeo llega a las vitrinas al confirmar la victoria, también en tenis.",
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

/**
 * «Novedades» que se enseñan una vez después de pulsar «Actualizar
 * aplicación». En cada publicación con cambios visibles: cambia `id` y
 * reescribe los puntos (máximo 5-6, que se lean en menos de un minuto).
 */
export const WHATS_NEW = {
  id: "2026-12-18-app-renovada",
  title: "Novedades de FutABLE",
  items: [
    {
      icon: "⚽",
      title: "El marcador, lo primero",
      text: "En Partida en directo el marcador y los botones de gol están arriba. «Gana» se ilumina cuando un equipo llega al objetivo, para no pulsarlo sin querer.",
    },
    {
      icon: "🎟️",
      title: "Apuestas en tres pasos",
      text: "Toca la pareja que crees que gana, afina el marcador y, si quieres, despliega los goleadores. El importe y el botón de apostar van juntos en la barra del boleto.",
    },
    {
      icon: "🎡",
      title: "Giro gratis a la vista",
      text: "Si aún no has girado la ruleta hoy, te avisamos junto a tu saldo. La ayuda y el autoveto están en «Cómo funcionan las apuestas».",
    },
    {
      icon: "📱",
      title: "Barra inferior más limpia",
      text: "Cinco botones: Inicio, Rankings, Jugar, Apuestas y Club. El Historial está dentro de Rankings y la Tienda dentro de Club, con un selector arriba.",
    },
    {
      icon: "🏠",
      title: "Inicio al grano",
      text: "La clasificación y la última partida aparecen justo después de tu temporada. Textos pequeños más legibles y pestañas en una sola línea.",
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

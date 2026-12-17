/**
 * «Novedades» que se enseñan una vez después de pulsar «Actualizar
 * aplicación». En cada publicación con cambios visibles: cambia `id` y
 * reescribe los puntos (máximo 5-6, que se lean en menos de un minuto).
 */
export const WHATS_NEW = {
  id: "2026-12-17-apuestas-claras",
  title: "Novedades de FutABLE",
  items: [
    {
      icon: "🎟️",
      title: "Apuestas más claras",
      text: "Arriba ves la partida abierta y quién juega en cada equipo. Las opciones van en lenguaje llano («2+ goles») y una barra fija te dice cuánto te juegas y cuánto ganas.",
    },
    {
      icon: "💰",
      title: "Todo en su sitio",
      text: "Si te faltan coins, los recibes desde Apuestas. Tus boletos muestran lo que ganas si aciertas, y si estás en la pista te lo decimos antes de que lo intentes.",
    },
    {
      icon: "🔘",
      title: "Marcador de botones más rápido",
      text: "Con el firmware nuevo, los goles ya no esperan a que la placa lea la partida. Al tocar el marcador en la tablet verás cuánto tardó el último gol y si la WiFi da cortes.",
    },
    {
      icon: "🪶",
      title: "Aún menos datos",
      text: "Solo se descargan las partidas nuevas y el resumen de coins ya no repite las fotos.",
    },
    {
      icon: "👕",
      title: "Saque de honor sigue en la tienda",
      text: "Camiseta Rayo (80 coins), Grip de pista (65) y Base Saque (95).",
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

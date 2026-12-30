/**
 * «Novedades» que se enseñan una vez después de pulsar «Actualizar
 * aplicación». En cada publicación con cambios visibles: cambia `id` y
 * reescribe los puntos (máximo 5-6, que se lean en menos de un minuto).
 */
export const WHATS_NEW = {
  id: "2026-12-30-noche-de-partido",
  title: "Novedades de FutABLE",
  items: [
    {
      icon: "✨",
      title: "La tienda estrena Noche de partido",
      text: "Ya puedes probar una equipación Faro, los Shorts de Banda y una Base Noche para tu muñeco.",
    },
    {
      icon: "🎽",
      title: "Tres piezas que combinan",
      text: "El panel teal y lima de la camiseta, los laterales del pantalón y las marcas de pista de la base comparten la paleta ABLE.",
    },
    {
      icon: "🪙",
      title: "Precios claros antes de comprar",
      text: "Camiseta Faro: 85 coins. Shorts de Banda: 60. Base Noche: 115. Las piezas compradas se quedan en tu colección.",
    },
    {
      icon: "⚽",
      title: "Ningún gol se queda por el camino",
      text: "Si se corta la wifi, el marcador de la mesa guarda el gol y lo envía al volver.",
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

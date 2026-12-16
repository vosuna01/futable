/**
 * «Novedades» que se enseñan una vez después de pulsar «Actualizar
 * aplicación». En cada publicación con cambios visibles: cambia `id` y
 * reescribe los puntos (máximo 5-6, que se lean en menos de un minuto).
 */
export const WHATS_NEW = {
  id: "2026-12-16-saque-de-honor",
  title: "Novedades de FutABLE",
  items: [
    {
      icon: "👕",
      title: "Saque de honor · nueva selección",
      text: "Camiseta Rayo (80 coins), Grip de pista (65) y Base Saque (95). Integrados también sin 3D. Las compras anteriores siguen en tu colección.",
    },
    {
      icon: "🪶",
      title: "La app gasta mucho menos datos",
      text: "La liga ya no se descarga entera a cada momento: las fotos se guardan en el móvil y solo se vuelven a bajar si alguien cambia la suya.",
    },
    {
      icon: "🧯",
      title: "Si algo falla, lo verás",
      text: "En vez de una pantalla en blanco, la app explica que se ha detenido y te deja recargarla limpia o copiar el error para avisar.",
    },
    {
      icon: "🛍️",
      title: "La tienda va al grano",
      text: "El catálogo aparece primero. Cara, pelo y equipación están en la pestaña «Mi muñeco».",
    },
    {
      icon: "🔌",
      title: "La tablet sabe si el marcador de botones está vivo",
      text: "Arriba verás «Marcador conectado» o desde qué hora no da señal. Tócalo para ver el WiFi de la placa y si le quedan goles por enviar.",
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

/**
 * «Novedades» que se enseñan una vez después de pulsar «Actualizar
 * aplicación». En cada publicación con cambios visibles: cambia `id` y
 * reescribe los puntos (máximo 5-6, que se lean en menos de un minuto).
 */
export const WHATS_NEW = {
  id: "2026-12-21-resumen-del-ano",
  title: "Novedades de FutABLE",
  items: [
    {
      icon: "✨",
      title: "Tu 2026 en FutABLE",
      text: "Desde el 23 de diciembre, una tarjeta en Inicio abre tu resumen del año: partidas, pareja ideal, némesis, rachas y zapateros. Al final puedes compartirlo.",
    },
    {
      icon: "👥",
      title: "Apunta a varios de golpe",
      text: "En la tablet de pared, marca a todos los que vayan a jugar y apúntalos con un solo botón, en el orden en que los tocas.",
    },
    {
      icon: "📺",
      title: "Tablet más clara",
      text: "Los avisos de espera ya se leen, la cola se ve entera antes de empezar y al acabar sale quién entra después.",
    },
    {
      icon: "🎯",
      title: "Menos toques sin querer",
      text: "«Gana Madrid» y «Gana Barça» quedan en segundo plano hasta el primer gol, y los «−» sin goles se ven apagados.",
    },
    {
      icon: "📱",
      title: "Como una app de verdad",
      text: "En el móvil la pantalla ya no se amplía al pellizcar ni con doble toque.",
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

import { createClient } from "@supabase/supabase-js";
import backendSettings from "./backend-settings.json";
export const passwordFlow =
  typeof location !== "undefined" &&
  /type=(recovery|invite)/.test(location.hash);
// These are public client settings, protected by Auth, RLS and checked RPCs.
// Never place a secret key or service_role key here.
const url = import.meta.env.VITE_SUPABASE_URL || backendSettings.url,
  key =
    import.meta.env.VITE_SUPABASE_ANON_KEY || backendSettings.publishableKey;
const customProject = url !== backendSettings.url;
export const authSettings =
  url && key
    ? { url: `${url.replace(/\/$/, "")}/auth/v1/settings`, publishableKey: key }
    : null;
export const emailConfirmationRequired =
  import.meta.env.VITE_EMAIL_CONFIRMATION_REQUIRED === "true" ||
  (import.meta.env.VITE_EMAIL_CONFIRMATION_REQUIRED !== "false" &&
    (customProject || backendSettings.emailConfirmationRequired));
export const emailDeliveryEnabled =
  import.meta.env.VITE_EMAIL_DELIVERY_ENABLED === "true" ||
  (import.meta.env.VITE_EMAIL_DELIVERY_ENABLED !== "false" &&
    (customProject || backendSettings.emailDeliveryEnabled));
/**
 * Ninguna petición espera para siempre.
 *
 * Sin límite, una consulta que se queda a medias (la base de datos ocupada,
 * el móvil cambiando de wifi a datos) deja su promesa sin resolver, y con
 * ella el cerrojo que impide pisar una operación con la siguiente: la app se
 * queda colgada, sin recargar y sin dejar apuntar más goles hasta reiniciarla.
 * Cortando a los 15 segundos, el error se ve, el cerrojo se suelta y el
 * siguiente intento funciona. Los websockets de Realtime no pasan por aquí.
 */
export const DEADLINE = 15000;
export function withDeadline(send: typeof fetch, wait = DEADLINE): typeof fetch {
  return async (input, init) => {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), wait);
    init?.signal?.addEventListener("abort", () => abort.abort(), {
      once: true,
    });
    try {
      return await send(input, { ...init, signal: abort.signal });
    } catch (e) {
      if (abort.signal.aborted && !init?.signal?.aborted)
        throw new Error("La conexión ha tardado demasiado. Vuelve a intentarlo");
      throw e;
    } finally {
      clearTimeout(timer);
    }
  };
}

export const supabase =
  url && key
    ? createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
        global: { fetch: withDeadline(fetch) },
      })
    : null;

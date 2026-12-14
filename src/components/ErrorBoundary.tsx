import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * Sin esto, cualquier excepción al pintar desmonta toda la app y deja la
 * pantalla en blanco, sin pista de qué ha pasado (en el móvil no hay consola).
 * Aquí se enseña el error y se ofrece recargar limpiando la caché de la PWA,
 * que es lo que resuelve una mezcla de versiones tras una actualización.
 */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null; stack: string }
> {
  state = { error: null as Error | null, stack: "" };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("FutABLE se ha detenido", error, info.componentStack);
    this.setState({
      stack: (info.componentStack ?? "")
        .trim()
        .split("\n")
        .slice(0, 6)
        .join("\n"),
    });
  }
  private async reloadClean() {
    try {
      const regs = (await navigator.serviceWorker?.getRegistrations()) ?? [];
      await Promise.all(regs.map((r) => r.unregister()));
      const keys = (await caches?.keys()) ?? [];
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {
      // Sin service worker o sin Cache API: basta con recargar.
    }
    location.reload();
  }
  render() {
    const { error, stack } = this.state;
    if (!error) return this.props.children;
    const detail = `${error.name}: ${error.message}\n${stack}\n${navigator.userAgent}`;
    return (
      <main
        role="alert"
        style={{
          minHeight: "100dvh",
          padding: "32px 20px",
          fontFamily: "Mulish, system-ui, sans-serif",
          color: "#21193C",
          background: "#F8FAFC",
          maxWidth: 560,
          margin: "0 auto",
        }}
      >
        <h1 style={{ fontSize: 24, margin: "0 0 8px" }}>
          FutABLE se ha detenido
        </h1>
        <p style={{ margin: "0 0 20px", lineHeight: 1.5 }}>
          Algo ha fallado al mostrar la pantalla. Tus partidas y coins están a
          salvo en el servidor. Prueba a recargar; si se repite, envía el
          detalle a quien administra la liga.
        </p>
        <button
          onClick={() => void this.reloadClean()}
          style={{
            width: "100%",
            padding: "14px 16px",
            border: 0,
            borderRadius: 12,
            background: "#1DA099",
            color: "white",
            fontSize: 16,
            fontWeight: 700,
          }}
        >
          Recargar la app
        </button>
        <button
          onClick={() => void navigator.clipboard?.writeText(detail)}
          style={{
            width: "100%",
            marginTop: 10,
            padding: "12px 16px",
            border: "1px solid #CBD5E1",
            borderRadius: 12,
            background: "white",
            color: "#21193C",
            fontSize: 15,
          }}
        >
          Copiar el detalle del error
        </button>
        <pre
          style={{
            marginTop: 20,
            padding: 12,
            background: "white",
            border: "1px solid #E2E8F0",
            borderRadius: 8,
            fontSize: 12,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
          }}
        >
          {detail}
        </pre>
      </main>
    );
  }
}

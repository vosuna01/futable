import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dices } from "lucide-react";
import { wheelStop } from "../domain/wheel";

/**
 * Ruleta a pantalla completa. Gira sin parar hasta que el servidor dice qué
 * ha tocado y entonces frena justo en esa casilla: la rueda nunca enseña un
 * premio que no es. Con «reducir movimiento» no gira: muestra el premio.
 */
export function SpinOverlay({
  prizes,
  prize,
  error,
  balance,
  onClose,
}: {
  prizes: readonly number[];
  /** null mientras no ha llegado la respuesta. */
  prize: number | null;
  error: string;
  balance: number;
  onClose: () => void;
}) {
  const face = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [stopped, setStopped] = useState(false);
  const calm =
    typeof matchMedia !== "undefined" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Se lee en el bucle de animación sin reiniciarlo.
  const target = useRef<number | null>(null);
  target.current = prize == null ? null : prizes.indexOf(prize);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);

  useEffect(() => {
    if (calm) return;
    // Una vuelta cada 0,6 s mientras se espera; luego frenada de 2,5 s.
    const speed = 360 / 600,
      brake = 2500;
    let angle = 0,
      last = performance.now(),
      frame = 0,
      stop: { from: number; to: number; at: number } | null = null;
    const tick = (now: number) => {
      if (!stop && target.current != null && target.current >= 0) {
        stop = {
          from: angle,
          to: wheelStop(angle, target.current, prizes.length, speed, brake),
          at: now,
        };
      }
      if (stop) {
        const t = Math.min(1, (now - stop.at) / brake);
        angle = stop.from + (stop.to - stop.from) * (1 - (1 - t) ** 3);
        if (t === 1) {
          if (face.current)
            face.current.style.transform = `rotate(${angle}deg)`;
          setStopped(true);
          return;
        }
      } else angle += speed * (now - last);
      last = now;
      if (face.current) face.current.style.transform = `rotate(${angle}deg)`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [calm, prizes.length]);

  const done = !!error || (prize != null && (stopped || calm));
  useEffect(() => {
    if (done) close.current?.focus();
  }, [done]);

  return createPortal(
    <div
      className="spin-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Ruleta del día"
      onClick={(e) => {
        if (done && e.target === e.currentTarget) onClose();
      }}
    >
      <h2>
        <Dices size={20} /> Ruleta del día
      </h2>
      {!error && (
        <div className="spin-wheel">
          <div className="bets-wheel-face" ref={face} aria-hidden="true">
            {prizes.map((n, i) => (
              <span
                key={n}
                style={{
                  transform: `rotate(${(i + 0.5) * (360 / prizes.length)}deg)`,
                }}
              >
                <b>{n}</b>
              </span>
            ))}
          </div>
          <span className="bets-wheel-pin" aria-hidden="true" />
        </div>
      )}
      <div className="spin-result" aria-live="polite">
        {error ? (
          <p className="spin-error" role="alert">
            {error}
          </p>
        ) : done ? (
          <>
            <strong className="spin-prize">+{prize} coins</strong>
            <small>Ahora tienes {balance} coins</small>
          </>
        ) : (
          <small>Girando…</small>
        )}
      </div>
      <button
        ref={close}
        className="primary spin-close"
        onClick={onClose}
        disabled={!done}
        style={{ visibility: done ? "visible" : "hidden" }}
      >
        {error ? "Cerrar" : "¡Genial!"}
      </button>
    </div>,
    document.body,
  );
}

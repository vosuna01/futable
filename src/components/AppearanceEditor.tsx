import { useState } from "react";
import {
  RotateCcw,
  RotateCw,
  Check,
  UserRound,
  Scissors,
  Shirt,
} from "lucide-react";
import {
  SKIN_COLORS,
  HAIR_COLORS,
  KIT_COLORS,
  HAIRSTYLES,
  type Appearance,
} from "../domain/appearance";
import { characterFor } from "../domain/characters";
import type { Player } from "../domain/types";

const hairNames = {
  crop: "Corto",
  swept: "De lado",
  curls: "Recogido",

  long: "Largo",
  bald: "Rapado",
};
export function AppearanceEditor({
  value,
  onChange,
  player,
  busy,
  onRotate,
}: {
  value: Appearance;
  onChange: (value: Appearance) => void;
  player?: Player;
  busy: boolean;
  onRotate: (delta: number) => void;
}) {
  const [tab, setTab] = useState("face");
  const set = <K extends keyof Appearance>(key: K, v: Appearance[K]) =>
    onChange({ ...value, [key]: v });
  const faceAvailable = !!player && !!characterFor(player);
  const swatches = (
    key: "skin" | "hairColor" | "shirt" | "shorts" | "boots",
    label: string,
    colors: readonly string[],
  ) => (
    <fieldset>
      <legend>{label}</legend>
      <div className="avatar-editor-options">
        {colors.map((color, i) => (
          <button
            key={color}
            type="button"
            className="avatar-swatch"
            aria-label={`${label} ${i + 1}`}
            aria-pressed={value[key] === color}
            disabled={busy}
            style={{ background: color }}
            onClick={() => set(key, color)}
          />
        ))}
      </div>
    </fieldset>
  );
  return (
    <section className="avatar-editor" aria-label="Editor de personaje">
      <div className="avatar-editor-header">
        <div>
          <span className="avatar-editor-kicker">TU MUÑECO / VESTUARIO</span>
          <h3>Tu propia versión.</h3>
          <p>La misma base para todos. El resto lo decides tú.</p>
        </div>
        <span className="avatar-editor-badge">BASE GRATIS</span>
      </div>
      <div className="avatar-editor-tabs" aria-label="Secciones del editor">
        {[
          { id: "face", name: "Rostro", Icon: UserRound },
          { id: "hair", name: "Pelo", Icon: Scissors },
          { id: "kit", name: "Equipación", Icon: Shirt },
        ].map(({ id, name, Icon }) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            <Icon size={14} /> {name}
          </button>
        ))}
      </div>
      {tab === "face" && (
        <>
          <label>Cómo quieres aparecer</label>
          <div className="avatar-editor-options">
            <button
              disabled={busy || !faceAvailable}
              className="avatar-option"
              aria-pressed={value.face === "real"}
              onClick={() => set("face", "real")}
            >
              Mi cara real
            </button>
            <button
              disabled={busy}
              className="avatar-option"
              aria-pressed={value.face === "custom"}
              onClick={() => set("face", "custom")}
            >
              Crear mi rostro
            </button>
          </div>
          <p>
            {faceAvailable
              ? "Con cara real conservamos tu retrato y peinado. En Crear mi rostro puedes editar también el pelo y la barba. Tu foto de perfil se conserva."
              : "Tu jugador personalizable está listo. La cara real estará disponible cuando tengas un personaje de perfil preparado."}
          </p>
          {value.face === "custom" &&
            swatches("skin", "Tono de piel", SKIN_COLORS)}
          {value.face === "custom" && (
            <>
              <label>Color de ojos</label>
              <div className="avatar-editor-options">
                {(
                  [
                    ["brown", "Marrones"],
                    ["green", "Verdes"],
                    ["blue", "Azules"],
                  ] as const
                ).map(([v, n]) => (
                  <button
                    className="avatar-option"
                    key={v}
                    disabled={busy}
                    aria-pressed={value.eyes === v}
                    onClick={() => set("eyes", v)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <button
                className="avatar-option"
                disabled={busy}
                aria-pressed={value.beard}
                onClick={() => set("beard", !value.beard)}
              >
                {value.beard && <Check size={14} />} Barba
              </button>
            </>
          )}
        </>
      )}
      {tab === "hair" && value.face === "real" && (
        <div>
          <p>
            Tu retrato conserva su peinado original. Para cambiar el corte o el
            color del pelo, utiliza el rostro personalizable.
          </p>
          <button
            className="avatar-option"
            disabled={busy}
            onClick={() => set("face", "custom")}
          >
            Crear un rostro editable
          </button>
        </div>
      )}
      {tab === "hair" && value.face === "custom" && (
        <>
          <label>Corte de pelo</label>
          <div className="avatar-editor-options">
            {HAIRSTYLES.map((h) => (
              <button
                key={h}
                className="avatar-option"
                disabled={busy}
                aria-pressed={value.hair === h}
                onClick={() => set("hair", h)}
              >
                {hairNames[h]}
              </button>
            ))}
          </div>
          {swatches("hairColor", "Color de pelo", HAIR_COLORS)}
        </>
      )}
      {tab === "kit" && (
        <>
          {swatches("shirt", "Camiseta", KIT_COLORS)}
          {swatches("shorts", "Pantalón", KIT_COLORS)}
          {swatches("boots", "Botas", KIT_COLORS)}
          <label htmlFor="avatar-number">Tu dorsal</label>
          <input
            id="avatar-number"
            type="number"
            min="0"
            max="99"
            value={value.number}
            disabled={busy}
            onChange={(e) =>
              set(
                "number",
                Math.min(99, Math.max(0, Number(e.target.value) || 0)),
              )
            }
          />
          <p>
            Los diseños especiales de ropa y las celebraciones se consiguen en
            la tienda de abajo. Los colores básicos son siempre gratuitos.
          </p>
        </>
      )}
      <div className="avatar-editor-rotate">
        <button
          onClick={() => onRotate(-Math.PI / 4)}
          aria-label="Girar personaje a la izquierda"
        >
          <RotateCcw size={17} />
        </button>
        <button
          onClick={() => onRotate(Math.PI / 4)}
          aria-label="Girar personaje a la derecha"
        >
          <RotateCw size={17} />
        </button>
        <small>Gira el probador o arrastra el personaje.</small>
      </div>
      <p>
        Guarda tu conjunto en el probador para sincronizar tu aspecto en la
        ficha, la tablet y los goles.
      </p>
    </section>
  );
}

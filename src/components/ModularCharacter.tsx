import { useEffect, useRef, useState } from "react";
import * as T from "three";
import {
  characterFor,
  characterExpression,
  type CharacterMood,
} from "../domain/characters";
import { appearanceOf } from "../domain/appearance";
import { faceFit } from "../domain/character-fit";
import type { Player } from "../domain/types";
import { preloadCharacter } from "./PlayerCharacter";
import { FlatCharacter } from "./FlatCharacter";
import { foosballModel } from "./foosball-model";
import "./modular-character.css";

type View = { draw: (time: number) => void; visible: boolean };
const views = new Set<View>();
let renderer: T.WebGLRenderer | undefined,
  raf = 0,
  last = 0;
function acquire() {
  if (!renderer) {
    renderer = new T.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: "low-power",
    });
    renderer.setPixelRatio(1);
    renderer.setSize(272, 512, false);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
  }
  if (!raf) {
    const tick = (time: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || time - last < 50) return;
      last = time;
      for (const view of views) if (view.visible) view.draw(time);
    };
    raf = requestAnimationFrame(tick);
  }
  return renderer;
}
function release(view: View) {
  views.delete(view);
  if (!views.size) {
    cancelAnimationFrame(raf);
    raf = 0;
    renderer?.dispose();
    renderer = undefined;
  }
}

/** All characters share one WebGL context, including a full podium or player list. */
export default function ModularCharacter({
  player,
  items = [],
  mood = "idle",
  animate = true,
  rotation = 0,
  interactive = false,
  focus,
}: {
  player: Player;
  items?: string[];
  mood?: CharacterMood;
  animate?: boolean;
  rotation?: number;
  interactive?: boolean;
  focus?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    [failed, setFailed] = useState(false);
  const drag = useRef<{ start: number; angle: number; active: boolean }>({
    start: 0,
    angle: 0,
    active: false,
  });
  const angle = useRef(rotation);
  angle.current = rotation;
  const appearance = JSON.stringify(
      appearanceOf(
        player.appearance ?? { face: characterFor(player) ? "real" : "custom" },
      ),
    ),
    outfit = items.join("|");
  useEffect(() => {
    if (failed) return;
    const target = canvas.current,
      ctx = target?.getContext("2d");
    if (!target || !ctx) return;
    let active = true;
    let cleanup: (() => void) | undefined;
    const boot = async () => {
      const asset = characterFor(player);
      const [model, portraitImage] = await Promise.all([
        foosballModel(
          JSON.parse(appearance),
          outfit.split("|"),
          faceFit(player.id),
        ),
        JSON.parse(appearance).face === "real" && asset
          ? preloadCharacter(asset).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (!active) {
        model.dispose();
        return;
      }
      let webgl: T.WebGLRenderer;
      try {
        webgl = acquire();
      } catch {
        model.dispose();
        setFailed(true);
        return;
      }
      const scene = new T.Scene();
      scene.add(model.root);
      scene.add(new T.HemisphereLight("#fff8ea", "#72809a", 1.7));
      const light = new T.DirectionalLight("#fff4dd", 2.5);
      light.position.set(-3, 5, 5);
      scene.add(light);
      const rim = new T.DirectionalLight("#99e4dc", 1.7);
      rim.position.set(3, 3, -3);
      scene.add(rim);
      const framing: Record<string, [number, number]> = {
        shirt: [1.55, 1.55],
        shorts: [0.94, 1.1],
        boots: [0.26, 0.8],
        hands: [1.36, 2.1],
        head: [2.5, 1.45],
      };
      const [center, height] =
          framing[focus ?? ""] ??
          (mood === "idle" ? [1.65, 3.45] : [1.45, 4.05]),
        width = (height * 408) / 768;
      const camera = new T.OrthographicCamera(
        -width / 2,
        width / 2,
        height / 2,
        -height / 2,
        0.1,
        30,
      );
      camera.position.set(0, center + 0.45, 7);
      camera.lookAt(0, center, 0);
      const media = matchMedia("(prefers-reduced-motion: reduce)");
      let elapsed = 0,
        previous = 0,
        frame = -1,
        fromFrame = -1,
        expressionAt = 0,
        transitioning = false,
        image: HTMLImageElement | undefined = portraitImage ?? undefined,
        needsDraw = true,
        lastAngle = NaN;
      const face = document.createElement("canvas");
      face.width = 272;
      face.height = 205;
      const fc = face.getContext("2d")!;
      const texture = new T.CanvasTexture(face);
      texture.colorSpace = T.SRGBColorSpace;
      if (image) model.setFace(texture);
      let renderHeight = Math.min(
        512,
        Math.max(
          128,
          Math.ceil(target.clientHeight * Math.min(devicePixelRatio, 1.5)),
        ),
      );
      const sizeObserver = new ResizeObserver(([entry]) => {
        renderHeight = Math.min(
          512,
          Math.max(
            128,
            Math.ceil(
              entry.contentRect.height * Math.min(devicePixelRatio, 1.5),
            ),
          ),
        );
        needsDraw = true;
      });
      sizeObserver.observe(target);
      let lastDraw = 0,
        skinPicked = false;
      const motionChange = () => {
        needsDraw = true;
        previous = 0;
      };
      media.addEventListener("change", motionChange);
      const view: View = {
        visible: true,
        draw(time) {
          if (time - lastDraw < (mood === "idle" ? 100 : 50)) return;
          lastDraw = time;
          const currentAngle = angle.current + drag.current.angle;
          if (!animate || media.matches) {
            if (!needsDraw && lastAngle === currentAngle) return;
          }
          needsDraw = false;
          lastAngle = currentAngle;
          if (previous && animate && !media.matches)
            elapsed += Math.min(time - previous, 80);
          previous = time;
          const motion = animate && !media.matches;
          if (image) {
            const next = characterExpression(elapsed, mood, !motion);
            if (next !== frame) {
              fromFrame = frame < 0 ? next : frame;
              frame = next;
              expressionAt = elapsed;
              transitioning = true;
            }
            if (transitioning) {
              const cw = image.naturalWidth / 3,
                ch = image.naturalHeight / 2,
                scale = cw / 512;
              fc.clearRect(0, 0, 272, 205);
              const drawHead = (cell: number) =>
                fc.drawImage(
                  image,
                  (cell % 3) * cw + 120 * scale,
                  Math.floor(cell / 3) * ch,
                  272 * scale,
                  Math.min(180, (asset?.head ?? 205) - 8) * scale,
                  0,
                  0,
                  272,
                  Math.min(180, (asset?.head ?? 205) - 8),
                );
              const blend = motion
                ? Math.min(1, (elapsed - expressionAt) / 120)
                : 1;
              if (blend < 1 && fromFrame !== frame) {
                drawHead(fromFrame);
                fc.globalAlpha = blend;
              }
              drawHead(frame);
              fc.globalAlpha = 1;
              transitioning = blend < 1;
              if (!skinPicked) {
                skinPicked = true;
                const pixels = fc.getImageData(128, 112, 16, 16).data;
                let r = 0,
                  g = 0,
                  b = 0,
                  n = 0;
                for (let i = 0; i < pixels.length; i += 4) {
                  if (
                    pixels[i + 3] > 200 &&
                    pixels[i] > pixels[i + 1] &&
                    pixels[i + 1] > pixels[i + 2] + 4 &&
                    pixels[i] < 248
                  ) {
                    r += pixels[i];
                    g += pixels[i + 1];
                    b += pixels[i + 2];
                    n++;
                  }
                }
                if (n)
                  model.setSkin(
                    new T.Color().setRGB(
                      r / n / 255,
                      g / n / 255,
                      b / n / 255,
                      T.SRGBColorSpace,
                    ),
                  );
              }
              texture.needsUpdate = true;
            }
          }
          model.pose(
            elapsed / 1000,
            mood,
            motion,
            JSON.parse(appearance).face === "real"
              ? T.MathUtils.clamp(currentAngle, -0.35, 0.35)
              : currentAngle,
          );
          try {
            const renderWidth = Math.round((renderHeight * 272) / 512);
            webgl.setViewport(0, 0, renderWidth, renderHeight);
            webgl.setScissor(0, 0, renderWidth, renderHeight);
            webgl.setScissorTest(true);
            webgl.render(scene, camera);
            ctx.clearRect(0, 0, 272, 512);
            ctx.drawImage(
              webgl.domElement,
              0,
              512 - renderHeight,
              renderWidth,
              renderHeight,
              0,
              0,
              272,
              512,
            );
            if (!target.dataset.rendered) target.dataset.rendered = "true";
          } catch {
            if (active) setFailed(true);
          }
        },
      };
      views.add(view);
      const observer = new IntersectionObserver(([entry]) => {
        view.visible = entry.isIntersecting;
        previous = 0;
      });
      observer.observe(target);
      cleanup = () => {
        sizeObserver.disconnect();
        media.removeEventListener("change", motionChange);
        observer.disconnect();
        release(view);
        model.dispose();
        texture.dispose();
      };
    };
    void boot().catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [appearance, outfit, player.id, mood, animate, focus, failed]);
  if (failed)
    return (
      <FlatCharacter
        player={player}
        items={items}
        mood={mood}
        animate={animate}
      />
    );
  return (
    <span
      className="modular-character player-character"
      data-face={player.appearance?.face ?? "real"}
    >
      <span className="model-loading" aria-hidden="true">
        Preparando tu muñeco…
      </span>
      <canvas
        ref={canvas}
        width={272}
        height={512}
        role="img"
        aria-label={`Personaje modular de ${player.name}`}
        style={{
          touchAction: interactive ? "pan-y" : undefined,
          cursor: interactive ? "grab" : undefined,
        }}
        onPointerDown={
          interactive
            ? (e) => {
                drag.current.start = e.clientX;
                drag.current.active = true;
                e.currentTarget.setPointerCapture(e.pointerId);
              }
            : undefined
        }
        onPointerMove={
          interactive
            ? (e) => {
                if (drag.current.active) {
                  drag.current.angle +=
                    (e.clientX - drag.current.start) * 0.012;
                  if (player.appearance?.face !== "custom")
                    drag.current.angle = T.MathUtils.clamp(
                      drag.current.angle,
                      -0.35 - angle.current,
                      0.35 - angle.current,
                    );
                  drag.current.start = e.clientX;
                }
              }
            : undefined
        }
        onPointerUp={() => {
          drag.current.active = false;
        }}
        onPointerCancel={() => {
          drag.current.active = false;
        }}
      />
    </span>
  );
}

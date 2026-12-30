import { useEffect, useId, useState } from "react";
import { appearanceOf } from "../domain/appearance";
import { characterFor, type CharacterMood } from "../domain/characters";
import type { Player } from "../domain/types";
import { preloadCharacter } from "./PlayerCharacter";
import { AccessoryArt } from "./CharacterOutfit";
import { portraitSkin, softenPortraitNeck } from "./portrait-blend";

/** Lightweight modular view for browsers without WebGL2; no purchase becomes invisible. */
export function FlatCharacter({
  player,
  items,
  mood,
  animate,
  focus,
}: {
  player: Player;
  items: string[];
  mood: CharacterMood;
  animate: boolean;
  focus?: string;
}) {
  const a = appearanceOf(player.appearance),
    [portrait, setPortrait] = useState<{
      url: string;
      skin: string | null;
    } | null>(null);
  const face = portrait?.url ?? "";
  const id = useId().replaceAll(":", "");
  useEffect(() => {
    setPortrait(null);
    const asset = characterFor(player);
    let alive = true;
    if (a.face === "real" && asset)
      void preloadCharacter(asset)
        .then((img) => {
          if (!alive) return;
          const canvas = document.createElement("canvas");
          canvas.width = 272;
          canvas.height = 205;
          const ctx = canvas.getContext("2d")!,
            scale = img.naturalWidth / 1536;
          ctx.drawImage(
            img,
            120 * scale,
            0,
            272 * scale,
            Math.min(205, asset.head) * scale,
            0,
            0,
            272,
            Math.min(205, asset.head),
          );
          const color = portraitSkin(ctx);
          softenPortraitNeck(ctx);
          setPortrait({
            url: canvas.toDataURL(),
            skin: color ? `rgb(${color.join(" ")})` : null,
          });
        })
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [player.id, a.face]);
  const has = (v: string) => items.includes(v),
    gold = "#d9aa45",
    boots = has("vip-boots") ? gold : a.boots;
  const crown = has("vip-gold")
    ? gold
    : has("vip-silver")
      ? "#bdc9d2"
      : has("vip-bronze")
        ? "#bd8652"
        : null;

  return (
    <svg
      className="flat-character player-character"
      data-celebration={
        items.find((id) => id.startsWith("celebration-")) ?? "classic"
      }
      data-mood={mood}
      data-animate={animate}
      viewBox={
        (
          {
            head: "38 0 196 240",
            shirt: "42 178 188 190",
            shorts: "65 305 142 128",
            boots: "70 399 132 112",
          } as Record<string, string>
        )[focus ?? ""] ?? "0 0 272 512"
      }
      role="img"
      aria-label={`Personaje de ${player.name} · vista ligera`}
    >
      <defs>
        <clipPath id={id + "kit"}>
          <path d="M88 319Q80 273 68 235Q61 207 90 200L117 193H155L182 200Q211 207 204 235Q192 273 184 319Z" />
        </clipPath>
        <clipPath id={id + "face"}>
          <ellipse cx="136" cy="113" rx="54" ry="66" />
        </clipPath>
        <linearGradient id={id + "shine"}>
          <stop stopColor="#fff" stopOpacity=".28" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".16" />
        </linearGradient>
      </defs>
      <ellipse cx="136" cy="486" rx="83" ry="13" fill="#21193c20" />
      {has("base-saque") && <AccessoryArt items={["base-saque"]} group />}
      <g fill={portrait?.skin ?? a.skin}>
        <rect x="120" y="170" width="32" height="42" rx="10" />
        <ellipse
          cx="136"
          cy="106"
          rx="62"
          ry="80"
          visibility={face ? "hidden" : "visible"}
        />
        <ellipse
          cx="73"
          cy="112"
          rx="9"
          ry="17"
          visibility={face ? "hidden" : "visible"}
        />
        <ellipse
          cx="199"
          cy="112"
          rx="9"
          ry="17"
          visibility={face ? "hidden" : "visible"}
        />
      </g>
      <g fill={a.hairColor} visibility={face ? "hidden" : "visible"}>
        {a.hair !== "bald" && (
          <path d="M74 91Q66 9 136 21Q207 8 198 91L180 61Q131 83 92 61Z" />
        )}
        {a.hair === "long" && (
          <path d="M72 85L68 177L90 170L91 79M181 79L182 170L205 177L201 85Z" />
        )}
      </g>
      <g visibility={face ? "hidden" : "visible"}>
        <ellipse cx="113" cy="104" rx="10" ry="7" fill="white" />
        <ellipse cx="159" cy="104" rx="10" ry="7" fill="white" />
        <g
          fill={
            a.eyes === "blue"
              ? "#3973a0"
              : a.eyes === "green"
                ? "#648552"
                : "#493528"
          }
        >
          <circle cx="113" cy="104" r="5" />
          <circle cx="159" cy="104" r="5" />
        </g>
        <path
          d="M120 144Q136 156 152 144"
          fill="none"
          stroke="#985b51"
          strokeWidth="3"
        />
        {a.beard && (
          <path
            d="M93 134Q136 185 179 134Q174 181 136 182Q98 180 93 134Z"
            fill={a.hairColor}
          />
        )}
      </g>
      {face && (
        <image
          href={face}
          x="0"
          y="0"
          width="272"
          height="205"
          preserveAspectRatio="none"
        />
      )}
      <path
        d="M88 319Q80 273 68 235Q61 207 90 200L117 193H155L182 200Q211 207 204 235Q192 273 184 319Z"
        fill={a.shirt}
      />
      {has("shirt-faro") && (
        <g clipPath={`url(#${id}kit)`}>
          <path d="M120 205H152L160 319H112Z" fill="#127b76" />
          <path
            d="M115 206L123 205L115 319H107ZM157 205L165 206L169 319H161Z"
            fill="#b0ca62"
          />
        </g>
      )}
      {has("shirt-heritage") && (
        <path
          d="M108 208V319M135 203V324M162 208V319"
          stroke="#21193c"
          strokeWidth="12"
        />
      )}
      {has("shirt-striker") && (
        <path
          d="M92 256L180 245M92 270L181 259"
          stroke="#f4f1e8"
          strokeWidth="7"
        />
      )}
      {has("shirt-rayo") && (
        <g clipPath={`url(#${id}kit)`}>
          <path d="M70 274L203 219L204 248L79 300Z" fill="#21193c" />
          <path
            d="M70 274L203 219M79 300L204 248"
            stroke="#b0ca62"
            strokeWidth="3"
          />
        </g>
      )}
      <path
        d="M117 195Q136 210 155 195"
        stroke="#f4f1e8"
        strokeWidth="5"
        fill="none"
      />
      <text
        x="136"
        y="267"
        textAnchor="middle"
        fontFamily="sans-serif"
        fontWeight="900"
        fontSize="30"
        fill="#f4f1e8"
      >
        {a.number}
      </text>
      {has("vip-gloves") && (
        <g>
          <circle cx="106" cy="231" r="11" fill={gold} />
          <path d="M102 236V225H109L111 231L108 237Z" fill="#21193c" />
        </g>
      )}
      <g fill={a.shorts}>
        <path d="M88 319Q136 330 184 319L179 378H93Z" />
      </g>
      {has("shorts-pro") && (
        <path d="M96 328V368M176 328V368" stroke="#f4f1e8" strokeWidth="5" />
      )}
      {has("shorts-banda") && (
        <g>
          <path
            d="M94 329L111 330L109 376H94ZM161 330L178 329V376H163Z"
            fill="#127b76"
          />
          <path
            d="M97 343L107 338M97 359L107 354M165 338L175 343M165 354L175 359"
            stroke="#b0ca62"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      )}
      <g fill={a.skin}>
        <rect x="100" y="373" width="72" height="40" rx="9" />
      </g>
      <g fill="#f4f1e8">
        <rect x="100" y="405" width="72" height="58" rx="8" />
      </g>
      <path d="M101 411H129M143 411H171" stroke={a.shirt} strokeWidth="5" />
      <g fill={boots} stroke="#21193c" strokeWidth="3">
        <path d="M98 452H174Q185 452 185 465V479H87V465Q87 452 98 452Z" />
        <path d="M136 455V476" />
      </g>
      {has("boots-velocity") && (
        <path
          d="M90 467L120 460M151 460L180 467"
          stroke="#b0ca62"
          strokeWidth="4"
        />
      )}
      {has("boots-grip") && !has("vip-boots") && (
        <g>
          <path d="M88 476H184" stroke="#b0ca62" strokeWidth="5" />
          <rect x="99" y="458" width="74" height="14" rx="3" fill="#102e32" />
          <path
            d="M108 460V470M119 460V470M130 460V470M141 460V470M152 460V470M163 460V470"
            stroke="#53716a"
            strokeWidth="2"
          />
          <path d="M103 455H169" stroke="#b0ca62" strokeWidth="2" />
        </g>
      )}
      <path
        d="M88 319Q80 273 68 235Q61 207 90 200L117 193H155L182 200Q211 207 204 235Q192 273 184 319Z"
        fill={`url(#${id}shine)`}
      />
      <AccessoryArt
        items={items.filter((x) => !x.startsWith("vip-") && x !== "base-saque")}
        group
      />
      {crown && (
        <path
          d="M84 49L84 17L110 35L136 5L162 35L188 17L188 49Z"
          fill={crown}
          stroke="#947336"
          strokeWidth="2"
        />
      )}
    </svg>
  );
}

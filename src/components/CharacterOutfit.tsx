import { COSMETICS } from "../domain/cosmetics";
import { useId, useRef, useCallback, lazy, Suspense } from "react";
import type { Player } from "../domain/types";
import { PlayerCharacter } from "./PlayerCharacter";
import {
  faceFit,
  faceTransform,
  type CharacterPose,
} from "../domain/character-fit";
import type { CharacterMood } from "../domain/characters";
export function AccessoryArt({
  items,
  viewBox = "0 0 272 512",
  group = false,
}: {
  items: string[];
  viewBox?: string;
  group?: boolean;
}) {
  const id = useId().replaceAll(":", "");
  const Root = group ? "g" : "svg";
  return (
    <Root
      className={group ? undefined : "character-accessories"}
      viewBox={group ? undefined : viewBox}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id + "gold"} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#fff2bd" />
          <stop offset=".4" stopColor="#dbab3c" />
          <stop offset=".75" stopColor="#ffdd7e" />
          <stop offset="1" stopColor="#ad751d" />
        </linearGradient>
        <linearGradient id={id + "visor"} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#133c47" />
          <stop offset=".45" stopColor="#1da099" />
          <stop offset="1" stopColor="#08252f" />
        </linearGradient>
        <linearGradient id={id + "rim"} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#edf5d5" />
          <stop offset=".45" stopColor="#b0ca62" />
          <stop offset="1" stopColor="#3d7356" />
        </linearGradient>
      </defs>
      {items.includes("base-saque") && (
        <g>
          <path
            d="M31 480L63 463H209L241 480V495H31Z"
            fill="#21193c"
            stroke="#b0ca62"
            strokeWidth="2"
          />
          <path d="M40 478L67 466H205L232 478Z" fill="#127b76" />
          <path
            d="M55 476L72 469H200L217 476ZM136 469V478"
            stroke="#eaf4d3"
            strokeWidth="1"
            fill="none"
          />
          <ellipse
            cx="136"
            cy="474"
            rx="24"
            ry="4"
            stroke="#eaf4d3"
            strokeWidth="1"
            fill="none"
          />
          {[45, 227].map((x) => (
            <circle key={x} cx={x} cy="482" r="2" fill="#b0ca62" />
          ))}
        </g>
      )}
      {items.includes("base-noche") && (
        <g>
          <path
            d="M77 469L91 461H181L195 469L205 479L195 489H77L67 479Z"
            fill="#21193c"
            stroke="#b0ca62"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M83 470L94 464H178L189 470L196 479L189 485H83L76 479Z"
            fill="#127b76"
          />
          <path
            d="M89 479H183M136 467V485"
            stroke="#eaf4d3"
            strokeWidth="1.5"
          />
          <ellipse
            cx="136"
            cy="476"
            rx="24"
            ry="7"
            fill="none"
            stroke="#b0ca62"
            strokeWidth="1.5"
          />
        </g>
      )}
      {items.includes("visor-cordoba") && (
        <g>
          <path
            d="M65 96L78 102M196 102L207 95"
            stroke="#18353e"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            d="M76 90Q105 82 130 93Q136 97 142 93Q168 82 196 90L191 118Q167 133 145 116Q136 108 127 116Q104 133 81 118Z"
            fill={"url(#" + id + "visor)"}
            stroke="#bdd7bb"
            strokeWidth="3"
          />
          <path
            d="M84 94Q104 87 124 96M149 96Q171 87 188 94"
            fill="none"
            stroke="#c2f6d2"
            strokeWidth="2"
            opacity=".8"
          />
          <path
            d="M91 96L84 111M103 94L91 118M159 95L151 109"
            stroke="#ecfff9"
            strokeWidth="3"
            opacity=".18"
          />
          <path
            d="M128 100Q136 94 144 100"
            fill="none"
            stroke="#b0ca62"
            strokeWidth="3"
          />
          <circle cx="78" cy="100" r="2" fill="#b0ca62" />
          <circle cx="194" cy="100" r="2" fill="#b0ca62" />
        </g>
      )}
      {items.includes("orbit-cordoba-back") && (
        <g fill="none" stroke="#5bd0b5" strokeWidth="2" opacity=".48">
          <ellipse
            cx="136"
            cy="315"
            rx="115"
            ry="34"
            transform="rotate(-20 136 315)"
          />
          <ellipse
            cx="136"
            cy="275"
            rx="111"
            ry="28"
            transform="rotate(24 136 275)"
          />
        </g>
      )}
      {items.includes("orbit-cordoba") && (
        <g className="accessory-orbit">
          <path
            d="M28 326Q70 370 176 329Q216 313 244 287"
            fill="none"
            stroke="#9ce7cb"
            strokeWidth="3"
          />
          <path
            d="M36 257Q93 319 228 284"
            fill="none"
            stroke="#b0ca62"
            strokeWidth="2"
          />
          <circle cx="40" cy="337" r="5" fill="#b0ca62" />
          <circle cx="230" cy="301" r="4" fill="#a4f3d9" />
          <circle cx="198" cy="293" r="2" fill="#efffda" />
        </g>
      )}
      {items.includes("base-cordoba") && (
        <g>
          <ellipse cx="136" cy="506" rx="118" ry="8" fill="#111c2530" />
          <path
            d="M22 492Q136 465 250 492V504Q136 529 22 504Z"
            fill="#192637"
            stroke="#354859"
            strokeWidth="2"
          />
          <ellipse
            cx="136"
            cy="492"
            rx="114"
            ry="18"
            fill={"url(#" + id + "rim)"}
          />
          <ellipse cx="136" cy="490" rx="98" ry="12" fill="#207b68" />
          <path
            d="M44 490H228M136 479V501"
            stroke="#d7f0cc"
            strokeWidth="1"
            opacity=".65"
          />
          <ellipse
            cx="136"
            cy="490"
            rx="18"
            ry="5"
            fill="none"
            stroke="#d7f0cc"
            opacity=".65"
          />
          <path
            d="M28 501Q136 523 244 501"
            fill="none"
            stroke="#90c495"
            strokeWidth="2"
          />
          <path
            d="M101 507L111 508M118 509L130 509M143 509L155 508M164 508L174 506"
            stroke="#b0ca62"
            strokeWidth="2"
          />
        </g>
      )}
      {items.includes("aura") && (
        <g className="accessory-aura" fill="none" stroke="#6bd7a7">
          <ellipse
            cx="136"
            cy="300"
            rx="118"
            ry="192"
            opacity=".22"
            strokeWidth="5"
          />
          <ellipse
            cx="136"
            cy="300"
            rx="110"
            ry="183"
            opacity=".4"
            strokeWidth="2"
          />
        </g>
      )}
      {items.includes("gold-base") && (
        <g>
          <ellipse cx="136" cy="498" rx="100" ry="12" fill="#21193c22" />
          <path
            d="M50 478Q136 451 222 478V492Q136 518 50 492Z"
            fill={`url(#${id}gold)`}
          />
          <ellipse cx="136" cy="478" rx="86" ry="15" fill="#fae4a4" />
        </g>
      )}
      {items.includes("cap") && (
        <g>
          <path
            d="M77 56Q81 1 136 2Q191 2 198 57Z"
            fill="#1da099"
            stroke="#116960"
            strokeWidth="3"
          />
          <path
            d="M90 48Q153 36 211 57Q221 71 200 75L130 62Z"
            fill="#127b76"
            stroke="#0c5955"
            strokeWidth="3"
          />
          <path
            d="M127 14L115 39M127 14L142 37M119 31H137"
            fill="none"
            stroke="#f4fff5"
            strokeWidth="5"
          />
        </g>
      )}
      {items.includes("crown") && (
        <g fill={`url(#${id}gold)`} stroke="#a87528" strokeWidth="2">
          <path d="M76 25L96 45L117 9L137 38L159 7L179 43L201 24L187 68Q136 80 88 67Z" />
          <path d="M88 63Q136 72 187 64L185 77Q137 88 90 77Z" />
          <circle cx="137" cy="57" r="5" fill="#1da099" />
        </g>
      )}
      {items.includes("glasses") && (
        <g stroke="#d3ad57" strokeWidth="4" fill="#17122bec">
          <path
            d="M76 96L69 91M196 96L204 90M126 102Q136 94 146 102"
            fill="none"
          />
          <path d="M78 92Q100 85 125 93L122 116Q100 132 82 116Z" />
          <path d="M147 93Q172 85 194 92L190 116Q170 132 150 116Z" />
          <path
            d="M88 97L105 94M156 97L173 94"
            stroke="#ffffff77"
            strokeWidth="2"
          />
        </g>
      )}
      {items.includes("spark") && (
        <g className="accessory-spark" fill="#e8bc58">
          {[
            [30, 180],
            [235, 230],
            [42, 350],
            [230, 110],
            [220, 410],
          ].map(([x, y], i) => (
            <path key={i} d={`M${x} ${y - 10}l3 7 8 3-8 3-3 8-3-8-8-3 8-3Z`} />
          ))}
        </g>
      )}
    </Root>
  );
}
const ModularCharacter = lazy(() => import("./ModularCharacter"));
export function CharacterOutfit(props: {
  player: Player;
  items?: string[];
  mood?: CharacterMood;
  animate?: boolean;
  rotation?: number;
  interactive?: boolean;
  focus?: string;
}) {
  return (
    <span className="character-outfit" data-mood={props.mood ?? "idle"}>
      <Suspense fallback={<LegacyCharacterOutfit {...props} />}>
        <ModularCharacter {...props} />
      </Suspense>
    </span>
  );
}
function LegacyCharacterOutfit({
  player,
  items = [],
  mood = "idle",
  animate = true,
}: {
  player: Player;
  items?: string[];
  mood?: CharacterMood;
  animate?: boolean;
}) {
  const frontBody = useRef<SVGGElement>(null),
    backBody = useRef<SVGGElement>(null),
    head = useRef<SVGGElement>(null);
  const follow = useCallback((p: CharacterPose) => {
    const body = `translate(136 ${260 + p.bodyY}) rotate(${p.bodyAngle}) translate(-136 -260)`;
    frontBody.current?.setAttribute("transform", body);
    backBody.current?.setAttribute("transform", body);
    head.current?.setAttribute(
      "transform",
      `translate(136 ${p.headPivot}) rotate(${p.headAngle}) translate(-136 -${p.headPivot})`,
    );
  }, []);
  const bySlot = (slot: string) =>
    items.filter((id) => COSMETICS.find((c) => c.id === id)?.slot === slot);
  const bases = bySlot("base"),
    faces = bySlot("face"),
    hats = bySlot("head"),
    effects = bySlot("effect");
  return (
    <span className="character-outfit" data-mood={mood} data-animate={animate}>
      {bases.length > 0 && <AccessoryArt items={bases} />}
      <span className="character-rig">
        {items.includes("orbit-cordoba") && (
          <svg
            className="character-accessories accessory-rear"
            viewBox="0 0 272 512"
            aria-hidden="true"
          >
            <g ref={backBody}>
              <AccessoryArt items={["orbit-cordoba-back"]} group />
            </g>
          </svg>
        )}
        <PlayerCharacter {...{ player, mood, animate }} onPose={follow} />
        <svg
          className="character-accessories accessory-front"
          viewBox="0 0 272 512"
          aria-hidden="true"
        >
          <g ref={frontBody}>
            <AccessoryArt items={effects} group />
            <g ref={head}>
              <AccessoryArt items={hats} group />
              <g transform={faceTransform(faceFit(player.id))}>
                <AccessoryArt items={faces} group />
              </g>
            </g>
          </g>
        </svg>
      </span>
    </span>
  );
}

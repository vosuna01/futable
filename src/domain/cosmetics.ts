import { MODULAR_COSMETICS } from "./appearance";
export type CosmeticSlot =
  | "head"
  | "face"
  | "effect"
  | "base"
  | "shirt"
  | "shorts"
  | "boots"
  | "hands"
  | "celebration";
export const WEEKLY_COLLECTION = {
  key: "2026-12-30-noche",
  title: "Noche de partido",
  date: "2026-12-30",
  items: ["shirt-faro", "shorts-banda", "base-noche"],
} as const;
export const COSMETICS = [
  ...MODULAR_COSMETICS,
  {
    id: "shirt-faro",
    name: "Camiseta Faro",
    slot: "shirt",
    cost: 85,
    description:
      "Panel central teal y dos ribetes lima, moldeados sobre tu camiseta.",
  },
  {
    id: "shorts-banda",
    name: "Shorts de Banda",
    slot: "shorts",
    cost: 60,
    description:
      "Paneles laterales de pista con remate lima sobre las piernas juntas.",
  },
  {
    id: "base-noche",
    name: "Base Noche",
    slot: "base",
    cost: 115,
    description:
      "Plataforma octogonal en ciruela y teal con marcas de pista grabadas.",
  },
  {
    id: "shirt-rayo",
    name: "Camiseta Rayo",
    slot: "shirt",
    cost: 80,
    description:
      "Banda diagonal azul noche con ribetes lima, moldeada sobre tu camiseta.",
  },
  {
    id: "boots-grip",
    name: "Grip de pista",
    slot: "boots",
    cost: 65,
    description:
      "Frente de golpeo estriado, suela lima y acabado de goma sobre el pie único.",
  },
  {
    id: "base-saque",
    name: "Base Saque",
    slot: "base",
    cost: 95,
    description:
      "Una pequeña mesa de futbolín bajo tu figura: tablero teal, líneas y cuatro remaches.",
  },
  {
    id: "visor-cordoba",
    name: "Visor Córdoba",
    slot: "face",
    cost: 65,
    description: "Lente envolvente en teal, con puente y patillas a medida.",
  },
  {
    id: "orbit-cordoba",
    name: "Órbita de pista",
    slot: "effect",
    cost: 90,
    description: "Dos órbitas de luz con profundidad alrededor de tu figura.",
  },
  {
    id: "base-cordoba",
    name: "Base Córdoba",
    slot: "base",
    cost: 110,
    description: "Un pedestal de estadio, con césped y el sello de la pista.",
  },
  {
    id: "glasses",
    name: "Gafas Pro",
    slot: "face",
    cost: 40,
    description: "La mirada de quien viene a ganar.",
  },
  {
    id: "cap",
    name: "Gorra ABLE",
    slot: "head",
    cost: 80,
    description: "Tu club, tu estilo.",
  },
  {
    id: "crown",
    name: "Corona del Rey",
    slot: "head",
    cost: 150,
    description: "Para quien vive en la pista.",
  },
  {
    id: "aura",
    name: "Aura ABLE",
    slot: "effect",
    cost: 100,
    description: "Energía verde para entrar con presencia.",
  },
  {
    id: "spark",
    name: "Gol Estelar",
    slot: "effect",
    cost: 60,
    description: "Una celebración con luz propia.",
  },
  {
    id: "gold-base",
    name: "Base de Oro",
    slot: "base",
    cost: 120,
    description: "Un pedestal a la altura de tu personaje.",
  },
] as const;
export type CosmeticId = (typeof COSMETICS)[number]["id"];
export function tryCosmetic(items: string[], id: string) {
  const next = COSMETICS.find((i) => i.id === id);
  if (!next) return items;
  return [
    ...items.filter(
      (i) => COSMETICS.find((c) => c.id === i)?.slot !== next.slot,
    ),
    id,
  ];
}
export const classificationCoins = (wallet: {
  balance: number;
  score?: number;
}) => wallet.score ?? wallet.balance;

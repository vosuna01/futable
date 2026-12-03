export const SKIN_COLORS = [
  "#f0c8ab",
  "#ddb08d",
  "#bc875f",
  "#965f41",
  "#68422f",
  "#422c25",
] as const;
export const HAIR_COLORS = [
  "#211a19",
  "#50372b",
  "#865234",
  "#d6b36a",
  "#b3b0ac",
  "#af593b",
] as const;
export const KIT_COLORS = [
  "#1da099",
  "#21193c",
  "#f4f1e8",
  "#a32944",
  "#2352a1",
  "#b0ca62",
] as const;
export const HAIRSTYLES = ["crop", "swept", "curls", "long", "bald"] as const;
export type Appearance = {
  version: 1;
  face: "real" | "custom";
  skin: string;
  hairColor: string;
  hair: (typeof HAIRSTYLES)[number];
  shirt: string;
  shorts: string;
  boots: string;
  number: number;
  eyes: "brown" | "green" | "blue";
  beard: boolean;
};
export const DEFAULT_APPEARANCE: Appearance = {
  version: 1,
  face: "real",
  skin: SKIN_COLORS[1],
  hairColor: HAIR_COLORS[0],
  hair: "crop",
  shirt: KIT_COLORS[0],
  shorts: KIT_COLORS[1],
  boots: KIT_COLORS[1],
  number: 10,
  eyes: "brown",
  beard: false,
};
export function appearanceOf(value?: Partial<Appearance> | null): Appearance {
  return { ...DEFAULT_APPEARANCE, ...value };
}
export const MODULAR_COSMETICS = [
  {
    id: "shirt-striker",
    name: "Camiseta Striker",
    slot: "shirt",
    cost: 75,
    description: "Paneles técnicos y doble banda de competición.",
  },
  {
    id: "shirt-heritage",
    name: "Camiseta Heritage",
    slot: "shirt",
    cost: 85,
    description: "Rayas verticales, cuello clásico y escudo de la liga.",
  },
  {
    id: "shorts-pro",
    name: "Pantalón Pro",
    slot: "shorts",
    cost: 55,
    description: "Dos franjas laterales para el pantalón del muñeco.",
  },
  {
    id: "boots-velocity",
    name: "Botas Velocity",
    slot: "boots",
    cost: 70,
    description: "Acabado satinado y bandas lima sobre el pie de golpeo.",
  },
  {
    id: "celebration-salute",
    name: "La reverencia",
    slot: "celebration",
    cost: 60,
    description: "Una inclinación del muñeco para saludar a la grada.",
  },
  {
    id: "celebration-spin",
    name: "Vuelta de rey",
    slot: "celebration",
    cost: 100,
    description: "Una vuelta completa sobre el eje del futbolín al marcar.",
  },
  {
    id: "celebration-heart",
    name: "Doble bote",
    slot: "celebration",
    cost: 80,
    description: "Dos saltos cortos con tu muñeco y su conjunto equipado.",
  },
  {
    id: "vip-boots",
    name: "Botas de Oro",
    slot: "boots",
    cost: 1,
    description: "Exclusivas de la Bota de Oro de la temporada anterior.",
  },
  {
    id: "vip-gloves",
    name: "Insignia Guante de Oro",
    slot: "hands",
    cost: 1,
    description: "Insignia dorada del mejor defensa, integrada en la camiseta.",
  },
  {
    id: "vip-gold",
    name: "Corona de Oro",
    slot: "head",
    cost: 1,
    description: "Campeón de la liga anterior. Solo se gana en la pista.",
  },
  {
    id: "vip-silver",
    name: "Corona de Plata",
    slot: "head",
    cost: 1,
    description: "Subcampeón de la liga anterior.",
  },
  {
    id: "vip-bronze",
    name: "Corona de Bronce",
    slot: "head",
    cost: 1,
    description: "Tercer puesto de la liga anterior.",
  },
] as const;

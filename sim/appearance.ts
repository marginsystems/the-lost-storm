import { isFields } from './content/read.ts';

export interface HeroAppearance {
  readonly physique: number;
  readonly hairStyle: number;
  readonly skinTone: number;
  readonly hairColor: number;
  readonly eyeColor: number;
}

export const DEFAULT_APPEARANCE: HeroAppearance = {
  physique: 50, hairStyle: 0, skinTone: 0, hairColor: 0, eyeColor: 0,
};

export interface CreatorHairStyle {
  readonly id: string;
  readonly label: string;
}

export const CREATOR_HAIR: readonly CreatorHairStyle[] = [
  { id: 'hair_cropped', label: 'Cropped' },
  { id: 'hair_braid', label: 'Tied Up' },
  { id: 'hair_sidepart', label: 'Side Part' },
  { id: 'hair_knot', label: 'High Knot' },
];

export const APPEARANCE_LIMITS: HeroAppearance = {
  physique: 100, hairStyle: CREATOR_HAIR.length, skinTone: 5, hairColor: 5, eyeColor: 5,
};

export function plainHero(hero: string): boolean {
  return hero === 'man' || hero === 'woman';
}

function swatch(value: unknown, key: keyof HeroAppearance): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= APPEARANCE_LIMITS[key] ? value : DEFAULT_APPEARANCE[key];
}

export function readAppearance(value: unknown): HeroAppearance | undefined {
  if (!isFields(value)) return undefined;
  const size: unknown = value['physique'];
  return {
    physique: typeof size === 'number' && Number.isFinite(size) ? Math.min(APPEARANCE_LIMITS.physique, Math.max(0, Math.round(size))) : DEFAULT_APPEARANCE.physique,
    hairStyle: swatch(value['hairStyle'], 'hairStyle'),
    skinTone: swatch(value['skinTone'], 'skinTone'),
    hairColor: swatch(value['hairColor'], 'hairColor'),
    eyeColor: swatch(value['eyeColor'], 'eyeColor'),
  };
}

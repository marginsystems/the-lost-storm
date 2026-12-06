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

export const APPEARANCE_LIMITS: HeroAppearance = {
  physique: 100, hairStyle: 2, skinTone: 3, hairColor: 3, eyeColor: 3,
};

export const CREATOR_HAIR: readonly string[] = ['hair_cropped', 'hair_braid'];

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

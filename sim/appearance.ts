import { isFields } from './content/read.ts';

export interface HeroAppearance {
  readonly physique: number;
  readonly hairStyle: number;
  readonly beardStyle?: number;
  readonly skinTone: number;
  readonly hairColor: number;
  readonly eyeColor: number;
}

export const DEFAULT_APPEARANCE: HeroAppearance = {
  physique: 50, hairStyle: 0, skinTone: 0, hairColor: 0, eyeColor: 0,
};

export type CreatorFrame = 'man' | 'woman';

export interface CreatorStyle {
  readonly id: string;
  readonly label: string;
}

export const CREATOR_HAIR: Readonly<Record<CreatorFrame, readonly CreatorStyle[]>> = {
  man: [
    { id: 'hair_cropped', label: 'Cropped' },
    { id: 'hair_man_half_tie', label: 'Half Tie' },
    { id: 'hair_man_quiff', label: 'Swept Quiff' },
    { id: 'hair_man_low_tie', label: 'Low Tie' },
    { id: 'hair_man_long', label: 'Long Sweep' },
  ],
  woman: [
    { id: 'hair_bob', label: 'Short Bob' },
    { id: 'hair_braid', label: 'Tied Up' },
    { id: 'hair_sidepart', label: 'Side Part' },
    { id: 'hair_knot', label: 'High Knot' },
    { id: 'hair_woman_long', label: 'Long Waves' },
  ],
};

export const CREATOR_BEARD: readonly CreatorStyle[] = [
  { id: 'beard_stubble', label: 'Stubble' },
  { id: 'beard_short', label: 'Short Beard' },
  { id: 'beard_full', label: 'Full Beard' },
];

export const APPEARANCE_LIMITS: Omit<HeroAppearance, 'hairStyle' | 'beardStyle'> = {
  physique: 100, skinTone: 5, hairColor: 5, eyeColor: 5,
};

export function plainHero(hero: string): hero is CreatorFrame {
  return hero === 'man' || hero === 'woman';
}

function choice(value: unknown, max: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : 0;
}

export function readAppearance(value: unknown, frame: CreatorFrame): HeroAppearance | undefined {
  if (!isFields(value)) return undefined;
  const size: unknown = value['physique'];
  const beardStyle: number = frame === 'man' ? choice(value['beardStyle'], CREATOR_BEARD.length) : 0;
  return {
    physique: typeof size === 'number' && Number.isFinite(size) ? Math.min(APPEARANCE_LIMITS.physique, Math.max(0, Math.round(size))) : DEFAULT_APPEARANCE.physique,
    hairStyle: choice(value['hairStyle'], CREATOR_HAIR[frame].length),
    ...(beardStyle === 0 ? {} : { beardStyle }),
    skinTone: choice(value['skinTone'], APPEARANCE_LIMITS.skinTone),
    hairColor: choice(value['hairColor'], APPEARANCE_LIMITS.hairColor),
    eyeColor: choice(value['eyeColor'], APPEARANCE_LIMITS.eyeColor),
  };
}

import { isFields } from './content/read.ts';
import { findMageLook, type MageLookId } from './mage-looks.ts';

export interface HeroAppearance {
  readonly physique: number;
  readonly proportions?: BodyProportions;
  readonly hairStyle: number;
  readonly beardStyle?: number;
  readonly skinTone: number;
  readonly hairColor: number;
  readonly eyeColor: number;
  readonly mageLook?: MageLookId;
  readonly mageMotion?: boolean;
}

export const BODY_PARTS = ['shoulders', 'chest', 'waist', 'hips', 'arms', 'legs'] as const;
export type BodyPart = typeof BODY_PARTS[number];
export type BodyProportions = Readonly<Record<BodyPart, number>>;

export const PROPORTION_LIMIT = 100;
export const NEUTRAL_PROPORTION = PROPORTION_LIMIT / 2;
export const DEFAULT_PROPORTIONS: BodyProportions = {
  shoulders: NEUTRAL_PROPORTION,
  chest: NEUTRAL_PROPORTION,
  waist: NEUTRAL_PROPORTION,
  hips: NEUTRAL_PROPORTION,
  arms: NEUTRAL_PROPORTION,
  legs: NEUTRAL_PROPORTION,
};

const LEGACY_SHARE: BodyProportions = { shoulders: 0.55, chest: 0.35, waist: 0.9, hips: 0.7, arms: 0.45, legs: 0.65 };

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

export const APPEARANCE_LIMITS: Omit<HeroAppearance, 'hairStyle' | 'beardStyle' | 'proportions' | 'mageLook' | 'mageMotion'> = {
  physique: 100, skinTone: 5, hairColor: 5, eyeColor: 5,
};

export function plainHero(hero: string): hero is CreatorFrame {
  return hero === 'man' || hero === 'woman';
}

function choice(value: unknown, max: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : 0;
}

function proportion(value: unknown, fallback: number = NEUTRAL_PROPORTION): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(PROPORTION_LIMIT, Math.max(0, Math.round(value)))
    : fallback;
}

export function bodyProportions(appearance?: HeroAppearance): BodyProportions {
  if (appearance?.proportions !== undefined) return appearance.proportions;
  const offset: number = proportion(appearance?.physique) - NEUTRAL_PROPORTION;
  if (offset === 0) return DEFAULT_PROPORTIONS;
  return {
    shoulders: proportion(NEUTRAL_PROPORTION + offset * LEGACY_SHARE.shoulders),
    chest: proportion(NEUTRAL_PROPORTION + offset * LEGACY_SHARE.chest),
    waist: proportion(NEUTRAL_PROPORTION + offset * LEGACY_SHARE.waist),
    hips: proportion(NEUTRAL_PROPORTION + offset * LEGACY_SHARE.hips),
    arms: proportion(NEUTRAL_PROPORTION + offset * LEGACY_SHARE.arms),
    legs: proportion(NEUTRAL_PROPORTION + offset * LEGACY_SHARE.legs),
  };
}

function readProportions(value: unknown): BodyProportions | undefined {
  if (!isFields(value)) return undefined;
  return {
    shoulders: proportion(value['shoulders']),
    chest: proportion(value['chest']),
    waist: proportion(value['waist']),
    hips: proportion(value['hips']),
    arms: proportion(value['arms']),
    legs: proportion(value['legs']),
  };
}

export function readAppearance(value: unknown, frame: CreatorFrame): HeroAppearance | undefined {
  if (!isFields(value)) return undefined;
  const proportions: BodyProportions | undefined = readProportions(value['proportions']);
  const beardStyle: number = frame === 'man' ? choice(value['beardStyle'], CREATOR_BEARD.length) : 0;
  const mage: MageLookId | undefined = frame === 'woman' ? findMageLook(value['mageLook'])?.id : undefined;
  return {
    physique: proportion(value['physique']),
    ...(proportions === undefined ? {} : { proportions }),
    hairStyle: choice(value['hairStyle'], CREATOR_HAIR[frame].length),
    ...(beardStyle === 0 ? {} : { beardStyle }),
    skinTone: choice(value['skinTone'], APPEARANCE_LIMITS.skinTone),
    hairColor: choice(value['hairColor'], APPEARANCE_LIMITS.hairColor),
    eyeColor: choice(value['eyeColor'], APPEARANCE_LIMITS.eyeColor),
    ...(mage === undefined ? {} : { mageLook: mage, ...(value['mageMotion'] === true ? { mageMotion: true } : {}) }),
  };
}

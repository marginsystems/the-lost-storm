import { glideAt, glideTo, gliding } from './spring-token.ts';
import type { Glide, Spring } from './spring-token.ts';

export const TREE_LIGHT = {
  beside: 0.62,
  far: { few: 7, many: 3, fewCount: 12, manyCount: 160 },
  core: { full: 5, gone: 11 },
  reach: 2.5,
  hereReach: 3.7,
  hereFloor: 1.4,
  coreReach: 1.6,
  hole: 1.75,
  born: 0.66,
  dusk: { none: 0, advice: 0.34, search: 0.7, standing: 0.5 },
} as const;

export interface LitSpot {
  readonly id: string;
  readonly light: number;
  readonly here: number;
  readonly swell: number;
  readonly rise: number;
}

export interface LightWish {
  readonly lit: readonly string[];
  readonly at: string | null;
  readonly dusk: number;
}

export interface TreeLights {
  show(wish: LightWish, now: number): void;
  spots(now: number): readonly LitSpot[];
  dusk(now: number): number;
  crowd(): number;
  moving(now: number): boolean;
}

export interface LightSprings {
  readonly smooth: Spring;
  readonly bouncy: Spring;
}

interface Lit {
  light: Glide;
  here: Glide;
  swell: Glide;
  rise: Glide;
}

const DARK: Glide = { from: 0, to: 0, since: 0 };

export function farFloor(crowd: number): number {
  const { few, many, fewCount, manyCount } = TREE_LIGHT.far;
  const share: number = Math.min(1, Math.max(0, (crowd - fewCount) / (manyCount - fewCount)));
  return few + (many - few) * share;
}

export function coreShare(radius: number): number {
  const { full, gone } = TREE_LIGHT.core;
  return Math.min(1, Math.max(0, (gone - radius) / (gone - full)));
}

export function createTreeLights(springs: LightSprings): TreeLights {
  const { smooth, bouncy } = springs;
  const lights: Map<string, Lit> = new Map<string, Lit>();
  let dusk: Glide = DARK;
  let crowd: number = 0;
  const busy = (lit: Lit, now: number): boolean => gliding(lit.light, smooth, now) || gliding(lit.here, smooth, now) || gliding(lit.swell, bouncy, now) || gliding(lit.rise, bouncy, now);
  const sweep = (now: number): void => {
    for (const [id, lit] of lights) if (lit.light.to === 0 && !gliding(lit.light, smooth, now)) lights.delete(id);
  };
  return {
    show(wish: LightWish, now: number): void {
      const wanted: ReadonlySet<string> = new Set<string>(wish.lit);
      if (wanted.size > 0) crowd = wanted.size;
      const standing: boolean = wish.at !== null && wanted.has(wish.at);
      for (const id of wanted) if (!lights.has(id)) lights.set(id, { light: DARK, here: DARK, swell: DARK, rise: DARK });
      for (const [id, lit] of lights) {
        const here: boolean = standing && id === wish.at;
        const kept: boolean = wanted.has(id);
        lit.light = glideTo(lit.light, kept ? (standing && !here ? TREE_LIGHT.beside : 1) : 0, smooth, now);
        lit.here = glideTo(lit.here, here ? 1 : 0, smooth, now);
        lit.swell = glideTo(lit.swell, kept ? 1 : 0, bouncy, now);
        lit.rise = glideTo(lit.rise, here ? 1 : 0, bouncy, now);
      }
      dusk = glideTo(dusk, wish.dusk, smooth, now);
    },
    spots(now: number): readonly LitSpot[] {
      sweep(now);
      return [...lights].map(([id, lit]: [string, Lit]): LitSpot => ({ id, light: glideAt(lit.light, smooth, now), here: glideAt(lit.here, smooth, now), swell: glideAt(lit.swell, bouncy, now), rise: glideAt(lit.rise, bouncy, now) }));
    },
    dusk: (now: number): number => glideAt(dusk, smooth, now),
    crowd: (): number => crowd,
    moving: (now: number): boolean => gliding(dusk, smooth, now) || [...lights.values()].some((lit: Lit): boolean => busy(lit, now)),
  };
}

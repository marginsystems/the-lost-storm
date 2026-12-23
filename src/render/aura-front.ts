import type { Color } from 'three';
import { flare, GROUND_LIGHT, spread } from './ground-light.ts';
import type { LightArms } from './light-arms.ts';
import { createLightArms } from './light-arms.ts';

export const AURA_FRONT = {
  time: 0.6,
  from: 0.06,
  turn: -0.9,
  height: GROUND_LIGHT.height + 0.05,
  shape: { arms: 5, arc: 1.2, pitch: 0.12, taper: 0.85, wobble: 0.2, halo: { width: 0.32, strength: 0.9 }, core: { width: 0.072, strength: 2.1, grain: 0.2 } },
  storm: { arms: 7, arc: 0.8, pitch: 0.05, taper: 0.7, wobble: 0.75, halo: { width: 0.6, strength: 0.55, grain: 0.7 }, core: { width: 0.05, strength: 1.1, grain: 0.75 } },
} as const;

export interface AuraFront {
  readonly meshes: LightArms['meshes'];
  place(this: void, x: number, y: number, z: number): void;
  pose(this: void, t: number): void;
}

export function frontReach(t: number): number {
  return AURA_FRONT.from + (1 - AURA_FRONT.from) * spread(t);
}

export function createAuraFront(color: Color, radius: number, heading: number, storm: boolean = false): AuraFront {
  const arms: LightArms = createLightArms(color, radius, heading, storm ? AURA_FRONT.storm : AURA_FRONT.shape);
  return {
    meshes: arms.meshes,
    place: arms.place,
    pose(t: number): void {
      arms.pose({ front: frontReach(t), turn: AURA_FRONT.turn * spread(t), strength: flare(t), time: t * AURA_FRONT.time });
    },
  };
}

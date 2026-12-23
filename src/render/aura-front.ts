import type { Color } from 'three';
import { flare, GROUND_LIGHT, spread } from './ground-light.ts';
import type { ArmShape, LightArms } from './light-arms.ts';
import { createLightArms } from './light-arms.ts';

export const AURA_FRONT = {
  time: 0.6,
  from: 0.06,
  turn: -0.9,
  height: GROUND_LIGHT.height + 0.05,
  shape: { arms: 4, arc: 1.5, pitch: 0.62, taper: 0.97, wobble: 0.12, halo: { width: 0.06, strength: 0.9, grain: 0.5 }, core: { width: 0.014, strength: 2.3, grain: 0.2 } },
  storm: { arms: 5, arc: 1.2, pitch: 0.85, taper: 0.97, wobble: 0.2, halo: { width: 0.06, strength: 0.8, grain: 0.6 }, core: { width: 0.013, strength: 2, grain: 0.4 } },
} as const;

export interface AuraFront {
  readonly meshes: LightArms['meshes'];
  place(this: void, x: number, y: number, z: number): void;
  pose(this: void, t: number): void;
}

export function frontReach(t: number): number {
  return AURA_FRONT.from + (1 - AURA_FRONT.from) * spread(t);
}

export function frontShape(shape: ArmShape, radius: number): ArmShape {
  const { halo, core } = shape;
  return { ...shape, wobble: shape.wobble * radius, halo: { ...halo, width: halo.width * radius }, core: { ...core, width: core.width * radius } };
}

export function createAuraFront(color: Color, radius: number, heading: number, storm: boolean = false): AuraFront {
  const arms: LightArms = createLightArms(color, radius, heading, frontShape(storm ? AURA_FRONT.storm : AURA_FRONT.shape, radius));
  return {
    meshes: arms.meshes,
    place: arms.place,
    pose(t: number): void {
      arms.pose({ front: frontReach(t), turn: AURA_FRONT.turn * spread(t), strength: flare(t), time: t * AURA_FRONT.time });
    },
  };
}

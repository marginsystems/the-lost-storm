import type { Color } from 'three';
import type { LightArms } from './light-arms.ts';
import { createLightArms } from './light-arms.ts';

export const CAST_GATHER = {
  from: 1.9,
  to: 0.55,
  turn: 2.4,
  rise: 0.2,
  fall: 0.12,
  shape: { arms: 3, arc: 2, pitch: 0.7, taper: 0.97, wobble: 0.2, halo: { width: 0.15, strength: 0.8, grain: 0.5 }, core: { width: 0.05, strength: 2, grain: 0.3 } },
} as const;

export interface CastGather {
  readonly meshes: LightArms['meshes'];
  place(this: void, x: number, y: number, z: number): void;
  pose(this: void, t: number, duration: number): void;
}

export function gatherScale(t: number): number {
  return CAST_GATHER.from + (CAST_GATHER.to - CAST_GATHER.from) * t * t;
}

export function gatherStrength(t: number): number {
  return Math.min(1, Math.max(0, t / CAST_GATHER.rise), Math.max(0, (1 - t) / CAST_GATHER.fall));
}

export function createCastGather(color: Color, heading: number): CastGather {
  const arms: LightArms = createLightArms(color, CAST_GATHER.from, heading, CAST_GATHER.shape);
  return {
    meshes: arms.meshes,
    place: arms.place,
    pose(t: number, duration: number): void {
      arms.pose({ front: gatherScale(t) / CAST_GATHER.from, turn: CAST_GATHER.turn * t, strength: gatherStrength(t), time: t * duration });
    },
  };
}

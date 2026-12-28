import type { Color } from 'three';
import type { ArmShape, LightArms } from './light-arms.ts';
import { createLightArms } from './light-arms.ts';

export interface GatherLook {
  readonly from: number;
  readonly to: number;
  readonly turn: number;
  readonly shape: ArmShape;
}

export const CAST_GATHER = {
  from: 1.9,
  to: 0.55,
  turn: 2.4,
  rise: 0.2,
  fall: 0.12,
  shape: { arms: 3, arc: 2, pitch: 0.7, taper: 0.97, wobble: 0.2, halo: { width: 0.15, strength: 0.8, grain: 0.5 }, core: { width: 0.05, strength: 2, grain: 0.3 } },
} as const;

export const WAVE_GATHER: GatherLook = {
  from: 0.95,
  to: 0.42,
  turn: 0,
  shape: { arms: 1, arc: 2.4, pitch: 0, taper: 0.85, wobble: 0.08, halo: { width: 0.12, strength: 0.32, grain: 0.55 }, core: { width: 0.05, strength: 0.85, grain: 0.3 } },
};

export interface CastGather {
  readonly meshes: LightArms['meshes'];
  place(this: void, x: number, y: number, z: number): void;
  pose(this: void, t: number, duration: number): void;
}

export function gatherScale(t: number, look: GatherLook = CAST_GATHER): number {
  return look.from + (look.to - look.from) * t * t;
}

export function gatherStrength(t: number): number {
  return Math.min(1, Math.max(0, t / CAST_GATHER.rise), Math.max(0, (1 - t) / CAST_GATHER.fall));
}

export function createCastGather(color: Color, heading: number, look: GatherLook = CAST_GATHER): CastGather {
  const arms: LightArms = createLightArms(color, look.from, heading, look.shape);
  return {
    meshes: arms.meshes,
    place: arms.place,
    pose(t: number, duration: number): void {
      arms.pose({ front: gatherScale(t, look) / look.from, turn: look.turn * t, strength: gatherStrength(t), time: t * duration });
    },
  };
}

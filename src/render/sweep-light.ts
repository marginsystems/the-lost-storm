import type { Color } from 'three';
import type { ArmShape, LightArms } from './light-arms.ts';
import { createLightArms, scaledArms } from './light-arms.ts';

export interface SweepLook {
  readonly from: number;
  readonly turn: number;
  readonly rise: number;
  readonly shape: ArmShape;
}

export type SweepKind = 'blade' | 'claw' | 'fire';

export const SWEEP = {
  clawReach: 2.2,
  blade: {
    from: 0.45,
    turn: 1.6,
    rise: 0.125,
    shape: { arms: 3, arc: 1.9, pitch: 0.42, taper: 0.97, wobble: 0.1, halo: { width: 0.06, strength: 0.6, grain: 0.4 }, core: { width: 0.016, strength: 1.7, grain: 0.2 } },
  },
  claw: {
    from: 0.45,
    turn: 1.6,
    rise: 0.125,
    shape: { arms: 3, arc: 1.7, pitch: 0.42, taper: 0.97, wobble: 0.1, halo: { width: 0.13, strength: 0.75, grain: 0.5 }, core: { width: 0.035, strength: 1.6, grain: 0.3 } },
  },
  fire: {
    from: 0.35,
    turn: 1.6,
    rise: 0.1,
    shape: { arms: 5, arc: 1.15, pitch: 0.7, taper: 0.95, wobble: 0.2, halo: { width: 0.12, strength: 0.9, grain: 0.7 }, core: { width: 0.025, strength: 2, grain: 0.45 } },
  },
} as const satisfies Readonly<Record<SweepKind, SweepLook>> & { readonly clawReach: number };

export interface Sweep {
  readonly meshes: LightArms['meshes'];
  place(this: void, x: number, y: number, z: number): void;
  pose(this: void, t: number): void;
}

export function bladeOrClaw(radius: number): SweepKind {
  return radius < SWEEP.clawReach ? 'claw' : 'blade';
}

export function sweepReach(from: number, t: number): number {
  return from + (1 - from) * (1 - (1 - t) * (1 - t));
}

export function sweepStrength(rise: number, t: number): number {
  return (1 - t * t) * Math.min(1, t / rise);
}

export function createSweep(color: Color, radius: number, heading: number, kind: SweepKind, duration: number): Sweep {
  const look: SweepLook = SWEEP[kind];
  const arms: LightArms = createLightArms(color, radius, heading, scaledArms(look.shape, radius));
  return {
    meshes: arms.meshes,
    place: arms.place,
    pose(t: number): void {
      arms.pose({ front: sweepReach(look.from, t), turn: look.turn * t, strength: sweepStrength(look.rise, t), time: t * duration });
    },
  };
}

import { Quaternion, Vector3, type Object3D } from 'three';
import { easeInOut } from './motion-blend.ts';
import { angleBetween } from '../../sim/world/movement.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';
import type { Blade } from './blade-sampler.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';

export const FOLLOW = { settle: 0.2, limit: 0.45, tiny: 1e-6 } as const;

export interface SpinFollow {
  sustain(root: Object3D, tip: Vector3, origin: ReadonlyVec2, bearing: number): void;
  reset(): void;
  ease(dt: number): boolean;
  restore(): void;
}

export function spinFollow({ holder }: Blade): SpinFollow | null {
  let joint: Object3D | null = holder.parent;
  while (joint !== null && joint.name !== 'upperarm_r' && joint.name !== 'DEF-upper_armR') joint = joint.parent;
  if (joint === null) return null;
  const arm: Object3D = joint;
  const pivot = new Vector3();
  const before = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  let corrected: boolean = false;
  let elapsed: number = 0;
  let turn: number = 0;
  const apply = (angle: number): void => {
    if (angle <= FOLLOW.tiny) return;
    before.copy(arm.quaternion);
    turnInWorld(arm, up, angle, spare);
    corrected = true;
  };
  return {
    restore(): void {
      if (corrected) arm.quaternion.copy(before);
      corrected = false;
    },
    sustain(root: Object3D, tip: Vector3, origin: ReadonlyVec2, bearing: number): void {
      arm.getWorldPosition(pivot);
      root.parent?.worldToLocal(pivot);
      const dx: number = tip.x - pivot.x;
      const dz: number = tip.z - pivot.z;
      const radius: number = Math.hypot(dx, dz);
      const across: number = (pivot.x - origin.x) * Math.cos(bearing) - (pivot.z - origin.z) * Math.sin(bearing);
      if (radius <= Math.abs(across)) return;
      const aim: number = bearing - Math.asin(across / radius);
      turn = Math.min(FOLLOW.limit, Math.max(0, angleBetween(Math.atan2(dx, dz), aim)));
      elapsed = 0;
      apply(turn);
    },
    reset(): void {
      turn = 0;
    },
    ease(dt: number): boolean {
      elapsed += dt;
      apply(turn * (1 - easeInOut(elapsed / FOLLOW.settle)));
      return corrected;
    },
  };
}

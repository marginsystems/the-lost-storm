import { Quaternion, Vector3, type Object3D } from 'three';
import { angleBetween } from '../../sim/world/movement.ts';
import { easeInOut } from './motion-blend.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';

const GUARD = {
  shortest: 0.35,
  opening: 0.18,
  raise: 0.83,
  settle: 0.91,
  load: -0.15,
  heave: 0.26,
  sweep: 0.57,
  aim: 0.87,
  pole: 0.001,
} as const;

const UP: Vector3 = new Vector3(0, 1, 0);

export interface StrikeGuard {
  start(clip: string, enemy: boolean, duration: number): void;
  turn(phase: number, yaw: number): void;
  look(yaw: number): void;
  restore(): void;
}

export function createStrikeGuard(hips: Object3D, head: Object3D): StrikeGuard | null {
  const parent: Object3D | null = hips.parent;
  const left: Object3D | undefined = hips.getObjectByName('thigh_l');
  const right: Object3D | undefined = hips.getObjectByName('thigh_r');
  if (parent === null || left?.parent !== hips || right?.parent !== hips) return null;
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const sample: Vector3 = new Vector3();
  const across: Vector3 = left.position.clone().sub(right.position);
  if (across.length() < GUARD.pole) return null;
  const forward: Vector3 = across.clone().normalize().applyQuaternion(hips.getWorldQuaternion(spare.q)).cross(UP).normalize();
  const face: Vector3 = forward.clone().applyQuaternion(head.getWorldQuaternion(spare.q).invert());
  const ahead: Vector3 = forward.clone().applyQuaternion(parent.getWorldQuaternion(spare.q).invert());
  const before: Quaternion = new Quaternion();
  let applied: boolean = false;
  let enabled: boolean = false;
  let from: number = 0;
  let target: number = 0;
  let weight: number = 0;

  const heading = (bone: Object3D, axis: Vector3): number => {
    sample.copy(axis).applyQuaternion(bone.getWorldQuaternion(spare.q));
    return Math.atan2(sample.x, sample.z);
  };
  const stance = (): number => {
    sample.copy(across).applyQuaternion(hips.getWorldQuaternion(spare.q));
    return Math.atan2(-sample.z, sample.x);
  };
  return {
    start(clip: string, enemy: boolean, duration: number): void {
      enabled = enemy && duration >= GUARD.shortest && (clip === 'Sword_Slam_Charged' || clip === 'Sword_Sweep');
      weight = 0;
      if (!enabled) return;
      from = angleBetween(heading(parent, ahead), stance());
      target = clip === 'Sword_Sweep' ? GUARD.sweep : GUARD.heave;
    },
    turn(phase: number, yaw: number): void {
      if (!enabled || phase >= 1) return;
      weight = easeInOut((1 - phase) / (1 - GUARD.settle));
      const winding: number = GUARD.load + easeInOut(phase / GUARD.raise) * (target - GUARD.load);
      const desired: number = from + easeInOut(phase / GUARD.opening) * (winding - from);
      before.copy(hips.quaternion);
      turnInWorld(hips, UP, angleBetween(stance(), yaw + desired) * weight, spare);
      applied = true;
    },
    look(yaw: number): void {
      if (!applied) return;
      turnInWorld(head, UP, angleBetween(heading(head, face), yaw) * GUARD.aim * weight, spare);
    },
    restore(): void {
      if (applied) hips.quaternion.copy(before);
      applied = false;
    },
  };
}

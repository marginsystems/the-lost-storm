import { Matrix3, Quaternion, Vector3, type Object3D } from 'three';
import { heldBlade, type Blade, type BladeRig } from './blade-sampler.ts';

const SLAM = {
  point: 0.012,
  descent: 0.23,
  close: 0.015,
  rebound: 0.032,
  ring: 0.15,
  arm: 0.94,
  limit: 0.82,
  minimum: 1e-6,
} as const;

export interface SlamBlade {
  apply(floor: number, leap: number | undefined, dt: number, seen: boolean): void;
  restore(): void;
}

export function slamBlade(rig: BladeRig, scale: number): SlamBlade | null {
  const blade: Blade | null = heldBlade(rig);
  const arm: Object3D | undefined = rig.model.getObjectByName('upperarm_r');
  const hand: Object3D | undefined = arm?.getObjectByName('hand_r');
  if (arm === undefined || hand === undefined || blade === null || blade.holder.parent !== hand) return null;
  const shoulder: Quaternion = new Quaternion();
  const wrist: Quaternion = new Quaternion();
  const turn: Quaternion = new Quaternion();
  const inverse: Matrix3 = new Matrix3();
  const normal: Vector3 = new Vector3();
  const tip: Vector3 = new Vector3();
  const axis: Vector3 = new Vector3();
  const origin: Vector3 = new Vector3();
  let applied: boolean = false;
  let airborne: boolean = false;
  let age: number = 0;

  const raise = (joint: Object3D, height: number, share: number): void => {
    const parent: Object3D | null = joint.parent;
    if (parent === null) return;
    const m = parent.matrixWorld.elements;
    normal.set(m[1], m[5], m[9]);
    origin.setFromMatrixPosition(joint.matrixWorld);
    const before: number = tip.y - origin.y;
    tip.sub(origin).applyMatrix3(inverse.setFromMatrix4(parent.matrixWorld).invert());
    const reach: number = tip.length() * normal.length();
    axis.crossVectors(tip, normal);
    if (reach < SLAM.minimum || axis.lengthSq() < SLAM.minimum ** 2) return;
    const target: number = Math.asin(Math.min(1, Math.max(-1, (height - origin.y) / reach)));
    const current: number = Math.asin(Math.min(1, Math.max(-1, before / reach)));
    joint.quaternion.premultiply(turn.setFromAxisAngle(axis.normalize(), Math.min(SLAM.limit, (target - current) * share)));
  };

  return {
    restore(): void {
      if (!applied) return;
      arm.quaternion.copy(shoulder);
      hand.quaternion.copy(wrist);
      applied = false;
    },
    apply(floor: number, leap: number | undefined, dt: number, seen: boolean): void {
      if (leap !== undefined && leap >= 0) airborne = true;
      if (!airborne || blade.holder.parent !== hand) return;
      const descent: number = leap === undefined ? 0 : SLAM.descent * Math.min(1, Math.max(0, (1 - leap) / SLAM.close));
      const rebound: number = SLAM.rebound * Math.sin(Math.PI * Math.min(1, age / SLAM.ring)) ** 2;
      if (leap === undefined) age += dt;
      if (!seen) return;
      const height: number = floor + scale * (SLAM.point + descent + rebound);
      blade.holder.localToWorld(tip.copy(blade.tip));
      if (tip.y >= height) return;
      shoulder.copy(arm.quaternion);
      wrist.copy(hand.quaternion);
      applied = true;
      raise(arm, height, SLAM.arm);
      blade.holder.localToWorld(tip.copy(blade.tip));
      raise(hand, height, 1);
    },
  };
}

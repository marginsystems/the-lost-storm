import { type Object3D, Quaternion, Vector3 } from 'three';
import { directionOf, type Vec2 } from '../../sim/math.ts';
import { angleBetween } from '../../sim/world/movement.ts';
import type { StruckJoints } from './body-joints.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';

export const CHEST_DRAW = {
  follow: 0.8,
  steady: 0.85,
} as const;

export interface ChestPull {
  readonly arch: number;
  readonly coil: number;
  readonly dip: number;
}

export interface ChestDraw {
  restore(): void;
  apply(yaw: number, pull: ChestPull): void;
}

interface Bent {
  readonly bone: Object3D;
  readonly clipped: Quaternion;
}

export function shoulderTurn(left: Vector3, right: Vector3, yaw: number): number {
  const [x, z]: readonly [number, number] = [left.x - right.x, left.z - right.z];
  return x === 0 && z === 0 ? 0 : angleBetween(yaw, Math.atan2(-z, x));
}

export function coilOf(turned: number, most: number): number {
  return Math.min(most, Math.max(-most, turned * CHEST_DRAW.follow));
}

function bent(bone: Object3D): Bent {
  return { bone, clipped: new Quaternion() };
}

export function createChestDraw({ chest, head, arms }: Pick<StruckJoints, 'chest' | 'head' | 'arms'>): ChestDraw {
  const torso: readonly Bent[] = chest.map(bent);
  const top: Bent | null = head === undefined ? null : bent(head);
  const all: readonly Bent[] = top === null ? torso : [...torso, top];
  const [left, right]: readonly (Object3D | undefined)[] = arms;
  const [leftAt, rightAt, axis]: readonly [Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3()];
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  let applied: boolean = false;

  const turn = (bone: Object3D, across: Vec2, pitch: number, twist: number): void => {
    axis.set(across.z * pitch, twist, -across.x * pitch);
    const angle: number = axis.length();
    if (angle > 0) turnInWorld(bone, axis.divideScalar(angle), angle, spare);
  };

  return {
    restore(): void {
      if (applied) for (const { bone, clipped } of all) bone.quaternion.copy(clipped);
      applied = false;
    },
    apply(yaw: number, { arch, coil, dip }: ChestPull): void {
      const ahead: Vec2 = directionOf(yaw);
      const twist: number = coil === 0 || left === undefined || right === undefined ? 0 : coilOf(shoulderTurn(left.getWorldPosition(leftAt), right.getWorldPosition(rightAt), yaw), coil);
      for (const { bone, clipped } of all) clipped.copy(bone.quaternion);
      applied = true;
      for (const { bone } of torso) turn(bone, ahead, -arch / torso.length, twist / torso.length);
      if (top !== null) turn(top.bone, ahead, dip + (torso.length > 0 ? arch * CHEST_DRAW.steady : 0), torso.length > 0 ? -twist * CHEST_DRAW.steady : 0);
    },
  };
}

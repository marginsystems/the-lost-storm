import type { Euler, Object3D, Quaternion, Vector3 } from 'three';

export interface TurnSpare {
  readonly q: Quaternion;
  readonly turn: Quaternion;
  readonly v: Vector3;
}

export function turnRoot(root: Object3D, x: number, y: number, z: number): void {
  const turn: Euler = root.rotation;
  if (Object.is(turn.x, x) && Object.is(turn.y, y) && Object.is(turn.z, z)) return;
  turn.set(x, y, z);
}

export function turnInWorld(bone: Object3D, axis: Vector3, angle: number, spare: TurnSpare): void {
  const parent: Object3D | null = bone.parent;
  if (parent === null || angle === 0) return;
  parent.getWorldQuaternion(spare.q);
  spare.v.copy(axis).applyQuaternion(spare.q.invert()).normalize();
  spare.turn.setFromAxisAngle(spare.v, angle);
  bone.quaternion.premultiply(spare.turn);
}

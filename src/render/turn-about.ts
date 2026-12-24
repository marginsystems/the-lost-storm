import { type Euler, type Object3D, Vector3 } from 'three';

const before: Vector3 = new Vector3();
const after: Vector3 = new Vector3();

export function turnAbout(root: Object3D, height: number, pitch: number, roll: number): void {
  if (pitch === 0 && roll === 0) return;
  const turn: Euler = root.rotation;
  before.set(0, height, 0).applyEuler(turn);
  turn.set(turn.x + pitch, turn.y, turn.z + roll);
  root.position.add(before.sub(after.set(0, height, 0).applyEuler(turn)));
}

export function pivotOf({ lift, height, scale }: { readonly lift: number; readonly height: number; readonly scale: number }, size: number): number {
  return lift > 0 ? (height * scale * size) / 2 : 0;
}

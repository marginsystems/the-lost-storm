import type { Object3D } from 'three';
import { Quaternion, Vector3 } from 'three';
import { turnInWorld } from './root-turn.ts';
import type { WakeGrounding } from './wake-grounding.ts';
import { WAKE_POSE, type WakePose } from './wake-pose.ts';

const UP: Vector3 = new Vector3(0, 1, 0);
const SIDE: Vector3 = new Vector3(1, 0, 0);

export interface WakeJoints {
  readonly head: Object3D | undefined;
  readonly neck: Object3D | undefined;
  readonly chest: readonly Object3D[];
}

export interface WakeLayer {
  undo(): void;
  apply(pose: WakePose): void;
}

export function createWakeLayer(root: Object3D, { head, neck, chest }: WakeJoints, grounded: Pick<WakeGrounding, 'restore'>): WakeLayer {
  const spare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const side: Vector3 = new Vector3();
  const layered: Object3D[] = [...new Set([...(head === undefined ? [] : [head]), ...(neck === undefined ? [] : [neck]), ...chest])];
  const beneath: Quaternion[] = layered.map((bone: Object3D): Quaternion => bone.quaternion.clone());
  let layering: boolean = false;
  const undo = (): void => {
    if (!layering) return;
    layering = false;
    grounded.restore();
    layered.forEach((bone: Object3D, index: number): void => {
      const under: Quaternion | undefined = beneath[index];
      if (under !== undefined) bone.quaternion.copy(under);
    });
  };
  const apply = (pose: WakePose): void => {
    layered.forEach((bone: Object3D, index: number): void => {
      beneath[index]?.copy(bone.quaternion);
    });
    layering = true;
    const turn: number = (pose.turn * WAKE_POSE.turnDegrees * Math.PI) / 180;
    if (neck !== undefined) turnInWorld(neck, UP, turn * WAKE_POSE.neckShare, spare);
    if (head !== undefined) turnInWorld(head, UP, turn * (1 - WAKE_POSE.neckShare), spare);
    side.copy(SIDE).applyAxisAngle(UP, root.rotation.y);
    if (head !== undefined && pose.dip > 0) turnInWorld(head, side, pose.dip, spare);
    if (pose.breath !== 0) for (const bone of chest) turnInWorld(bone, side, pose.breath / chest.length, spare);
  };
  return { undo, apply };
}

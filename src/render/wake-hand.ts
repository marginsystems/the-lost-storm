import type { Object3D } from 'three';
import { Quaternion, Vector3 } from 'three';
import { throughKnots } from './wake-pose.ts';

const SUPPORT = [
  { at: 0.12, value: 0 },
  { at: 0.24, value: 1 },
  { at: 0.38, value: 1 },
  { at: 0.46, value: 0 },
] as const;
const UP: Vector3 = new Vector3(0, 1, 0);
const DOWN: Vector3 = new Vector3(0, -1, 0);
const PALM_DEPTH_SHARE: number = 0.62;
const REACH_MARGIN: number = 0.0001;

export interface WakeHand {
  plant(floor: number, weight: number): void;
  restore(): void;
}

export function wakeHandWeight(share: number): number {
  return throughKnots(SUPPORT, share);
}

export function createWakeHand(root: Object3D): WakeHand | null {
  const upper: Object3D | undefined = root.getObjectByName('upperarm_l');
  const lower: Object3D | undefined = root.getObjectByName('lowerarm_l');
  const hand: Object3D | undefined = root.getObjectByName('hand_l');
  const index: Object3D | undefined = hand?.getObjectByName('index_01_l');
  const pinky: Object3D | undefined = hand?.getObjectByName('pinky_01_l');
  if (upper === undefined || lower?.parent !== upper || hand?.parent !== lower || index === undefined || pinky === undefined) return null;
  const shoulder: Vector3 = new Vector3();
  const elbow: Vector3 = new Vector3();
  const wrist: Vector3 = new Vector3();
  const palm: Vector3 = new Vector3();
  const toIndex: Vector3 = new Vector3();
  const toPinky: Vector3 = new Vector3();
  const normal: Vector3 = new Vector3();
  const offset: Vector3 = new Vector3();
  const target: Vector3 = new Vector3();
  const reach: Vector3 = new Vector3();
  const bend: Vector3 = new Vector3();
  const toElbow: Vector3 = new Vector3();
  const oldDirection: Vector3 = new Vector3();
  const newDirection: Vector3 = new Vector3();
  const originalWrist: Quaternion = new Quaternion();
  const plantedWrist: Quaternion = new Quaternion();
  const parentTurn: Quaternion = new Quaternion();
  const delta: Quaternion = new Quaternion();
  const rotations: readonly { readonly bone: Object3D; readonly authored: Quaternion }[] = [upper, lower, hand].map((bone: Object3D): { bone: Object3D; authored: Quaternion } => ({ bone, authored: new Quaternion() }));
  let planted: boolean = false;

  const aim = (bone: Object3D, from: Vector3, to: Vector3): void => {
    const parent: Object3D | null = bone.parent;
    if (parent === null) return;
    parent.getWorldQuaternion(parentTurn).invert();
    oldDirection.copy(from).normalize().applyQuaternion(parentTurn);
    newDirection.copy(to).normalize().applyQuaternion(parentTurn);
    bone.quaternion.premultiply(delta.setFromUnitVectors(oldDirection, newDirection));
  };

  return {
    plant(floor: number, weight: number): void {
      if (weight <= 0) return;
      upper.getWorldPosition(shoulder);
      lower.getWorldPosition(elbow);
      hand.getWorldPosition(wrist);
      hand.getWorldQuaternion(originalWrist);
      index.getWorldPosition(toIndex).sub(wrist);
      pinky.getWorldPosition(toPinky).sub(wrist);
      normal.crossVectors(toIndex, toPinky).normalize();
      if (normal.y > 0) normal.negate();
      if (normal.lengthSq() === 0) return;
      offset.copy(toIndex).add(toPinky).multiplyScalar(0.29);
      palm.copy(wrist).add(offset);
      delta.identity().slerp(plantedWrist.setFromUnitVectors(normal, DOWN), weight);
      plantedWrist.multiplyQuaternions(delta, originalWrist);
      offset.applyQuaternion(delta);
      palm.y += (floor + PALM_DEPTH_SHARE * offset.length() - palm.y) * weight;
      target.copy(palm).sub(offset);

      const upperLength: number = shoulder.distanceTo(elbow);
      const lowerLength: number = elbow.distanceTo(wrist);
      const maxReach: number = upperLength + lowerLength - REACH_MARGIN;
      const minReach: number = Math.abs(upperLength - lowerLength) + REACH_MARGIN;
      reach.subVectors(target, shoulder);
      if (reach.lengthSq() === 0 || maxReach <= minReach) return;
      const distance: number = Math.min(maxReach, Math.max(minReach, reach.length()));
      reach.normalize();
      const along: number = (upperLength ** 2 - lowerLength ** 2 + distance ** 2) / (2 * distance);
      const across: number = Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2));
      bend.subVectors(elbow, shoulder);
      bend.addScaledVector(reach, -bend.dot(reach));
      if (bend.lengthSq() < REACH_MARGIN ** 2) bend.copy(UP).addScaledVector(reach, -reach.y);
      if (bend.lengthSq() < REACH_MARGIN ** 2) return;
      toElbow.copy(reach).multiplyScalar(along).addScaledVector(bend.normalize(), across);
      target.copy(shoulder).addScaledVector(reach, distance);

      for (const { bone, authored } of rotations) authored.copy(bone.quaternion);
      planted = true;
      aim(upper, elbow.sub(shoulder), toElbow);
      lower.getWorldPosition(elbow);
      hand.getWorldPosition(wrist);
      aim(lower, wrist.sub(elbow), target.sub(elbow));
      lower.getWorldQuaternion(parentTurn).invert();
      hand.quaternion.multiplyQuaternions(parentTurn, plantedWrist);
    },
    restore(): void {
      if (!planted) return;
      planted = false;
      for (const { bone, authored } of rotations) bone.quaternion.copy(authored);
    },
  };
}

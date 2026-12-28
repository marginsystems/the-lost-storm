import { Quaternion, Vector3, type Object3D } from 'three';
import { heldBlade, type Blade } from './blade-sampler.ts';
import type { RigInstance } from './character-loader.ts';
import { createSpinStep, type SpinStep } from './spin-step.ts';
import { angleBetween } from '../../sim/world/movement.ts';
import { recoveryAngles } from './spin-brake.ts';
import { easeInOut } from './motion-blend.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';

interface SavedJoint {
  readonly bone: Object3D;
  readonly rotation: Quaternion;
  readonly position: Vector3;
}

interface Arm {
  readonly upper: Object3D;
  readonly elbow: Object3D;
  readonly wrist: Object3D;
}

export interface SpinPosture {
  restore(): void;
  feet(dt: number, floor: number): void;
  apply(phase: number, power: number, settle: number, braking: number): void;
}

function armOf(root: Object3D, left: boolean, mage: boolean): Arm | null {
  const side: string = left ? 'l' : 'r';
  const bone = (man: string, woman: string): Object3D | undefined => root.getObjectByName(mage ? 'DEF-' + woman + side.toUpperCase() : man + '_' + side);
  const upper = bone('upperarm', 'upper_arm');
  const elbow = bone('lowerarm', 'forearm');
  const wrist = bone('hand', 'hand');
  return upper && elbow && wrist ? { upper, elbow, wrist } : null;
}

export function spinPosture(rig: RigInstance, scale: number): SpinPosture | null {
  const { root } = rig;
  const mage: boolean = rig.def.frame === 'mage';
  const pelvis = root.getObjectByName(mage ? 'DEF-spine' : 'pelvis');
  const chest = root.getObjectByName(mage ? 'DEF-spine002' : 'spine_01');
  const head = root.getObjectByName(mage ? 'DEF-spine005' : 'neck_01');
  const reserve: Arm | null = armOf(root, true, mage);
  const sword: Arm | null = armOf(root, false, mage);
  const right: SpinStep | null = createSpinStep(root, false, mage, scale);
  const left: SpinStep | null = createSpinStep(root, true, mage, scale);
  if (!pelvis?.parent || !chest || !head || !sword || !reserve || !right || !left) return null;
  const base: Object3D = pelvis.parent;
  const seats: Object3D[] = mage ? base.children.filter((node: Object3D): boolean => node.name.startsWith('DEF-')) : [pelvis];
  const followers: Object3D[] = seats.filter((node: Object3D): boolean => /^DEF-(upper_arm|shoulder|breast|wep_hand|hair)/.test(node.name));
  const hair: Object3D[] = followers.filter((node: Object3D): boolean => node.name.startsWith('DEF-hair'));
  const parts = new Set<Object3D>([...seats, chest, head, reserve.upper, reserve.elbow, sword.upper, sword.elbow, sword.wrist]);
  const saved: SavedJoint[] = Array.from(parts, (bone: Object3D): SavedJoint => ({ bone, rotation: new Quaternion(), position: new Vector3() }));
  const spare: TurnSpare = { turn: new Quaternion(), q: new Quaternion(), v: new Vector3() };
  const axis = new Vector3();
  const target = new Vector3();
  const start = new Vector3();
  const pivot = new Vector3();
  const heading = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const swing = new Quaternion();
  let applied: boolean = false;
  let loadFeet: number = 0;
  let catchStep: number = 0;
  let orientation: number = 0;
  let blade: Blade | null = null;
  let held: number | null = null;

  const turn = (bone: Object3D, loose: readonly Object3D[], x: number, y: number, z: number): void => {
    axis.set(x, y, z).applyQuaternion(heading);
    const angle: number = axis.length();
    if (angle === 0) return;
    turnInWorld(bone, axis.divideScalar(angle), angle, spare);
    if (loose.length === 0) return;
    base.worldToLocal(bone.getWorldPosition(pivot));
    base.getWorldQuaternion(spare.q);
    swing.setFromAxisAngle(axis.applyQuaternion(spare.q.invert()), angle);
    for (const part of loose) {
      part.position.sub(pivot).applyQuaternion(swing).add(pivot);
      part.quaternion.premultiply(swing);
    }
  };

  const reach = (bone: Object3D, end: Vector3, x: number, y: number, z: number, amount: number): void => {
    if (bone.parent === null || amount <= 0) return;
    start.subVectors(end, bone.getWorldPosition(pivot)).normalize();
    target.set(x, y, z).normalize().applyQuaternion(heading);
    bone.parent.getWorldQuaternion(spare.q).invert();
    start.applyQuaternion(spare.q);
    target.applyQuaternion(spare.q);
    swing.setFromUnitVectors(start, target);
    spare.turn.identity().slerp(swing, amount);
    bone.quaternion.premultiply(spare.turn);
  };

  return {
    restore(): void {
      if (!applied) return;
      rig.restoreSecondaryMotion?.();
      left.restore();
      right.restore();
      for (const { bone, rotation, position } of saved) {
        bone.quaternion.copy(rotation);
        bone.position.copy(position);
      }
      applied = false;
    },
    feet(dt: number, floor: number): void {
      const angle: number = root.rotation.y - orientation;
      left.apply(angle, dt, floor, loadFeet, easeInOut((catchStep - 0.38) / 0.62), catchStep);
      right.apply(angle, dt, floor, loadFeet, easeInOut(catchStep / 0.58), catchStep);
    },
    apply(phase: number, power: number, settle: number, braking: number): void {
      loadFeet = power;
      orientation = root.rotation.y - phase;
      if (power <= 0) return;
      for (const { bone, rotation, position } of saved) {
        rotation.copy(bone.quaternion);
        position.copy(bone.position);
      }
      applied = true;
      heading.setFromAxisAngle(up, root.rotation.y);
      const drive: number = Math.sin(phase);
      const load: number = Math.cos(phase);
      const lift: number = Math.sin(phase - 0.74);
      const brace: number = easeInOut(settle);
      catchStep = Math.min(1, Math.max(0, (braking - 0.12) / 0.47));
      const effort: number = power * (1 - brace);
      const low: number = (mage ? 0.906 : 0.926) - 0.045 * load * (1 - brace) - 0.052 * Math.sin(settle * Math.PI);
      pelvis.getWorldPosition(start);
      target.set(-0.086 - 0.058 * load, low, 0.043 * drive).applyQuaternion(heading).multiplyScalar(scale).add(root.position);
      root.parent?.localToWorld(target);
      base.worldToLocal(start);
      base.worldToLocal(target);
      target.sub(start).multiplyScalar(power);
      for (const bone of seats) bone.position.add(target);
      turn(chest, followers, power * (0.15 + 0.078 * load), effort * (-0.24 + 0.19 * Math.sin(phase - 0.55)), power * (0.096 - 0.08 * lift));
      turn(head, hair, -power * 0.11, effort * (0.35 + 0.12 * drive), -power * 0.09);
      reach(reserve.upper, reserve.elbow.getWorldPosition(start), 0.85, -0.32 + 0.19 * load, -0.46, effort * 0.94);
      reach(reserve.elbow, reserve.wrist.getWorldPosition(start), 0.72, 0.42 - 0.25 * lift, -0.55, effort * 0.94);
      reach(sword.upper, sword.elbow.getWorldPosition(start), -0.81, -0.47 + 0.17 * lift, 0.27, effort * 0.92);
      reach(sword.elbow, sword.wrist.getWorldPosition(start), -0.57, -0.23 + 0.13 * lift, 0.86, effort * 0.95);
      if (blade === null || rig.inHands?.().includes(blade.holder) !== true) blade = heldBlade(rig);
      if (blade !== null && blade.holder.parent === sword.wrist) {
        blade.holder.updateWorldMatrix(true, false);
        start.copy(blade.tip).applyMatrix4(blade.holder.matrixWorld);
        const bearing: number = -0.69 + 0.18 * Math.sin(phase - 1.25);
        reach(sword.wrist, start, Math.sin(bearing), -0.10 + 0.18 * Math.sin(phase - 1.07), Math.cos(bearing), effort);
        blade.holder.updateWorldMatrix(true, false);
        start.copy(blade.tip).applyMatrix4(blade.holder.matrixWorld);
        root.worldToLocal(start);
        const actual: number = Math.atan2(start.x, start.z);
        if (braking === 0) held = actual;
        else if (held !== null) {
          const rest: number = recoveryAngles(rig, blade).rest;
          const winding: number = held + angleBetween(held, rest) * easeInOut(braking / 0.58);
          const pull: number = angleBetween(actual, winding);
          const weight: number = power * easeInOut(braking / 0.15);
          turn(sword.upper, [], 0, Math.tanh(1.6 * pull) * 0.57 * weight, 0);
        }
      } else held = null;
    },
  };
}

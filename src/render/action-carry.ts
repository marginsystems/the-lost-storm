import { Bone, type Object3D, Quaternion, Vector3 } from 'three';
import type { RigInstance } from './character-loader.ts';
import { easeInOut } from './motion-blend.ts';

const CARRY = {
  longest: 0.14,
  windup: 0.78,
  ease: 0.04,
  turnRate: 4.2,
  shiftRate: 1.8,
  support: 0.26,
  linked: { longest: 0.19, windup: 0.94, turnRate: 1.8, shiftRate: 0.9, lead: 0.25 },
  finish: 1e-6,
} as const;

interface Joint {
  readonly bone: Object3D;
  readonly raw: Quaternion;
  readonly seat: Vector3;
  readonly shown: Quaternion;
  readonly at: Vector3;
  readonly turn: Quaternion;
  readonly move: Vector3;
  readonly previous: Quaternion;
  readonly prior: Vector3;
}

export interface ActionCarry {
  begin(windup: number, pivot?: Vector3, linked?: boolean): boolean;
  restore(): void;
  step(dt: number, acting: boolean): void;
  place(root: Object3D): void;
  reset(): void;
}

export function createActionCarry(rig: Pick<RigInstance, 'model' | 'restoreSecondaryMotion'>): ActionCarry {
  const joints: Joint[] = [];
  const identity = new Quaternion();
  const delta = new Quaternion();
  rig.model.traverse((bone: Object3D): void => {
    if (!(bone instanceof Bone)) return;
    joints.push({
      bone, raw: new Quaternion(), seat: new Vector3(), shown: new Quaternion(), at: new Vector3(),
      turn: new Quaternion(), move: new Vector3(), previous: new Quaternion(), prior: new Vector3(),
    });
  });
  let adjusted: boolean = false;
  let elapsed: number = 0;
  let span: number = 0;
  let recent: number = 0;
  let previous: number = 0;
  let interval: number = 0;
  let pivot: Vector3 | undefined;
  let linked: boolean = false;
  const phase = (time: number): number => {
    const t: number = time / span;
    if (linked) return easeInOut(t * easeInOut(t / CARRY.linked.lead));
    return easeInOut(pivot === undefined ? t : t * easeInOut(t));
  };

  return {
    begin(windup: number, offset?: Vector3, chain: boolean = false): boolean {
      pivot = offset;
      span = 0;
      if (recent <= 0 || windup <= 0 || joints.length === 0) return false;
      linked = chain;
      const limits = linked ? CARRY.linked : CARRY;
      interval = previous;
      span = Math.min(limits.longest, windup * limits.windup);
      elapsed = 0;
      for (const joint of joints) {
        delta.copy(joint.previous).invert().multiply(joint.shown);
        joint.turn.identity().rotateTowards(delta, limits.turnRate * interval);
        joint.move.subVectors(joint.at, joint.prior).clampLength(0, limits.shiftRate * interval);
      }
      return true;
    },
    restore(): void {
      if (!adjusted) return;
      rig.restoreSecondaryMotion?.();
      for (const joint of joints) {
        joint.bone.quaternion.copy(joint.raw);
        joint.bone.position.copy(joint.seat);
      }
      adjusted = false;
    },
    reset(): void {
      previous = recent = span = 0;
    },
    place(root: Object3D): void {
      if (adjusted && pivot !== undefined) root.position.addScaledVector(pivot, 1 - easeInOut(elapsed / span));
    },
    step(dt: number, acting: boolean): void {
      if (!acting && recent <= 0) return;
      if (!acting) span = 0;
      const from: number = elapsed;
      elapsed = Math.min(span, elapsed + dt);
      adjusted = elapsed < span;
      const start: number = adjusted ? phase(from) : 0;
      const weight: number = adjusted ? (phase(elapsed) - start) / Math.max(CARRY.finish, 1 - start) : 1;
      const drift: number = adjusted && interval > 0 ? CARRY.ease * (Math.exp(-from / CARRY.ease) - Math.exp(-elapsed / CARRY.ease)) / interval : 0;
      for (const joint of joints) {
        const { bone, shown, at, turn, move } = joint;
        if (adjusted) {
          joint.raw.copy(bone.quaternion);
          joint.seat.copy(bone.position);
          delta.slerpQuaternions(identity, turn, drift);
          bone.quaternion.copy(shown).multiply(delta).slerp(joint.raw, weight);
          bone.position.copy(at).addScaledVector(move, drift).lerp(joint.seat, weight);
        }
        if (dt > 0 || recent <= 0) {
          joint.previous.copy(recent > 0 ? shown : bone.quaternion);
          joint.prior.copy(recent > 0 ? at : bone.position);
        }
        shown.copy(bone.quaternion);
        at.copy(bone.position);
      }
      if (dt > 0) previous = dt;
      recent = acting ? CARRY.support : Math.max(0, recent - dt);
    },
  };
}

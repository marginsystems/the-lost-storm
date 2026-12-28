import { type AnimationAction, type AnimationClip, Bone, type Object3D, PropertyBinding, Quaternion, Vector3 } from 'three';
import type { RigInstance } from './character-loader.ts';
import { CLIP_FOOTWORK } from './clip-footwork.ts';
import { easeInOut } from './motion-blend.ts';
import { stepSiblings, type StepSiblings } from './step-siblings.ts';

const CARRY = {
  longest: 0.14,
  windup: 0.78,
  ease: 0.04,
  turnRate: 4.2,
  shiftRate: 1.8,
  support: 0.26,
  gather: { power: 0.85, twist: 0.48 },
  linked: { longest: 0.24, windup: 0.98, turnRate: 1.8, shiftRate: 0.9, lead: 0.2 },
  spin: { longest: 0.19, windup: 0.98, turnRate: 0.7, shiftRate: 0.32, lead: 0.5, coast: 0.14 },
  ramp: 0.22,
  arc: { torso: 0.16, chest: 0.16, arms: -0.05, hands: -0.32 },
  finish: 1e-6,
} as const;

interface Joint {
  readonly bone: Object3D;
  readonly lead: number;
  readonly raw: Quaternion;
  readonly seat: Vector3;
  readonly size: Vector3;
  readonly scale: Vector3;
  readonly shown: Quaternion;
  readonly at: Vector3;
  readonly turn: Quaternion;
  readonly move: Vector3;
  readonly previous: Quaternion;
  readonly prior: Vector3;
  gathered?: Quaternion;
}

export interface ActionCarry {
  begin(windup: number, pivot?: Vector3, linked?: boolean): boolean;
  gather(duration: number): void;
  releaseGather(): void;
  restore(): void;
  step(dt: number, acting: boolean): void;
  rememberPose(): void;
  place(root: Object3D): void;
  reset(): void;
}

function travel(time: number, lead: number): number {
  const part: number = time + lead * time * (1 - time);
  const ramp: number = CARRY.ramp;
  const path: number = 1 - ramp;
  if (part < ramp) return part * part / (2 * ramp * path);
  if (part > path) return 1 - (1 - part) ** 2 / (2 * ramp * path);
  return (part - ramp / 2) / path;
}

type CarryRig = Pick<RigInstance, 'model' | 'restoreSecondaryMotion'> & Partial<Pick<RigInstance, 'def' | 'clips' | 'mixer'>>;

export function createActionCarry(rig: CarryRig): ActionCarry {
  const joints: Joint[] = [];
  const identity = new Quaternion();
  const delta = new Quaternion();
  const leads: Map<string, number> = new Map();
  for (const [group, amount] of Object.entries(CARRY.arc)) {
    for (const name of rig.def?.bodyParts[group] ?? []) leads.set(PropertyBinding.sanitizeNodeName(name), amount);
  }
  rig.model.traverse((bone: Object3D): void => {
    if (!(bone instanceof Bone)) return;
    joints.push({
      bone, lead: leads.get(bone.name) ?? 0, raw: new Quaternion(), seat: new Vector3(), shown: new Quaternion(), at: new Vector3(),
      size: new Vector3(), scale: new Vector3(),
      turn: new Quaternion(), move: new Vector3(), previous: new Quaternion(), prior: new Vector3(),
    });
  });
  const hips: Joint | undefined = joints.find((joint: Joint): boolean => joint.bone.name === 'DEF-spine');
  const torso: Joint | undefined = joints.find(({ bone, lead }: Joint): boolean => lead !== 0 && !leads.has(bone.parent?.name ?? ''));
  const waist: Joint | undefined = joints.find(({ bone }: Joint): boolean => bone === torso?.bone.parent);
  let anchors: StepSiblings | null | undefined;
  let rising: boolean = false;
  let adjusted: boolean = false;
  let elapsed: number = 0;
  let span: number = 0;
  let recent: number = 0;
  let previous: number = 0;
  let interval: number = 0;
  let pivot: Vector3 | undefined;
  let linked: boolean = false;
  let gatherLeft: number = 0;
  let gathered: boolean = false;
  const restoreGather = (handoff: boolean = false): void => {
    if (!gathered) return;
    for (const { bone, shown, gathered: pose } of joints) {
      if (pose === undefined) continue;
      if (handoff) delta.copy(bone.quaternion);
      bone.quaternion.copy(shown);
      if (handoff) shown.copy(delta);
    }
    gathered = false;
  };
  const phase = (time: number, lead: number): number => {
    const t: number = time / span;
    if (!linked) return easeInOut(t);
    const approach: number = pivot === undefined ? t / CARRY.linked.lead : (t - CARRY.spin.coast) / CARRY.spin.lead;
    return travel(t * easeInOut(approach), lead);
  };

  return {
    begin(windup: number, offset?: Vector3, chain: boolean = false): boolean {
      gatherLeft = 0;
      restoreGather(true);
      pivot = offset;
      span = 0;
      if (recent <= 0 || windup <= 0 || joints.length === 0) return false;
      linked = chain || offset !== undefined;
      const limits = offset !== undefined ? CARRY.spin : linked ? CARRY.linked : CARRY;
      interval = previous;
      span = Math.min(limits.longest, windup * limits.windup);
      elapsed = 0;
      const roll: AnimationClip | undefined = hips === undefined ? undefined : rig.clips?.actions.get('roll')?.clip;
      const source: AnimationAction | null = roll !== undefined && CLIP_FOOTWORK.get(roll.name) === 'tuck' ? rig.mixer?.existingAction(roll) ?? null : null;
      const landing: boolean = source !== null && source.enabled && source.isScheduled() && source.getEffectiveWeight() >= 1 - CARRY.finish
        && hips !== undefined && hips.at.distanceToSquared(hips.bone.position) > CARRY.finish;
      if (landing && hips !== undefined) {
        rig.restoreSecondaryMotion?.();
        if (anchors === undefined) {
          const chest: Object3D = hips.bone.getObjectByName('DEF-spine004') ?? hips.bone;
          const head: Object3D = hips.bone.getObjectByName('DEF-spine006') ?? chest;
          anchors = stepSiblings(hips.bone, chest, head, 'secondary');
        }
        rising = true;
      }
      for (const joint of joints) {
        delta.copy(joint.previous).invert().multiply(joint.shown);
        joint.turn.identity().rotateTowards(delta, limits.turnRate * interval);
        joint.move.subVectors(joint.at, joint.prior).clampLength(0, limits.shiftRate * interval);
        if (landing) {
          joint.shown.copy(joint.bone.quaternion);
          joint.at.copy(joint.bone.position);
        }
      }
      return true;
    },
    gather(duration: number): void {
      if (span <= 0 || elapsed > 0 || linked) return;
      gatherLeft = duration;
      for (const joint of joints) {
        if (joint.lead !== 0 || joint === waist) (joint.gathered ??= new Quaternion()).copy(joint.shown);
      }
    },
    releaseGather(): void {
      restoreGather();
      gatherLeft = 0;
    },
    restore(): void {
      if (!adjusted) {
        restoreGather();
        return;
      }
      gathered = false;
      rig.restoreSecondaryMotion?.();
      for (const joint of joints) {
        joint.bone.quaternion.copy(joint.raw);
        joint.bone.position.copy(joint.seat);
        joint.bone.scale.copy(joint.size);
      }
      adjusted = false;
    },
    rememberPose(): void {
      if (adjusted) return;
      for (const { bone, shown, at } of joints) {
        shown.copy(bone.quaternion);
        at.copy(bone.position);
      }
    },
    reset(): void {
      restoreGather();
      gatherLeft = 0;
      previous = recent = span = 0;
      rising = false;
    },
    place(root: Object3D): void {
      if (adjusted && pivot !== undefined) root.position.addScaledVector(pivot, 1 - easeInOut(elapsed / span));
    },
    step(dt: number, acting: boolean): void {
      if (!acting && recent <= 0) return;
      if (!acting) span = gatherLeft = 0;
      const left: number = gatherLeft;
      gatherLeft = Math.max(0, left - dt);
      gathered = gatherLeft > CARRY.finish;
      const catchUp: number = gathered ? 1 - (gatherLeft / left) ** CARRY.gather.power : 1;
      const from: number = elapsed;
      elapsed = Math.min(span, elapsed + dt);
      adjusted = elapsed < span;
      if (!adjusted) rising = false;
      if (rising) anchors?.sample();
      const drift: number = adjusted && interval > 0 ? CARRY.ease * (Math.exp(-from / CARRY.ease) - Math.exp(-elapsed / CARRY.ease)) / interval : 0;
      for (const joint of joints) {
        const { bone, shown, at, turn, move } = joint;
        if (adjusted) {
          const start: number = phase(from, joint.lead);
          const weight: number = (phase(elapsed, joint.lead) - start) / Math.max(CARRY.finish, 1 - start);
          joint.raw.copy(bone.quaternion);
          joint.seat.copy(bone.position);
          joint.size.copy(bone.scale);
          delta.slerpQuaternions(identity, turn, drift);
          bone.quaternion.copy(shown).multiply(delta).slerp(joint.raw, weight);
          bone.position.copy(at).addScaledVector(move, drift).lerp(joint.seat, weight);
          bone.scale.copy(joint.scale).lerp(joint.size, weight);
        }
        if (dt > 0 || recent <= 0) {
          joint.previous.copy(recent > 0 ? shown : bone.quaternion);
          joint.prior.copy(recent > 0 ? at : bone.position);
        }
        shown.copy(bone.quaternion);
        at.copy(bone.position);
        joint.scale.copy(bone.scale);
        if (gathered && joint.gathered !== undefined) {
          joint.gathered.slerp(shown, catchUp);
          if (joint !== waist) bone.quaternion.copy(joint.gathered);
          if (joint === torso && waist?.gathered !== undefined) {
            delta.copy(waist.shown).invert().multiply(waist.gathered);
            const twist: number = delta.angleTo(identity);
            if (twist > CARRY.gather.twist) delta.slerp(identity, 1 - CARRY.gather.twist / twist);
            bone.quaternion.premultiply(delta);
          }
        }
      }
      if (rising) {
        anchors?.restore();
        anchors?.follow();
      }
      if (dt > 0) previous = dt;
      recent = acting ? CARRY.support : Math.max(0, recent - dt);
    },
  };
}

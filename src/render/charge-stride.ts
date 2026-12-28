import { LinearInterpolant, PropertyBinding, Quaternion, QuaternionLinearInterpolant, Vector3, type AnimationClip, type Interpolant, type Object3D } from 'three';
import type { GaitClip } from './character-loader.ts';
import { easeInOut } from './motion-blend.ts';

const CHARGE = {
  preload: 0.09,
  drive: 0.17,
  brake: 0.27,
  longStride: 1.7,
  shortest: 0.55,
  longest: 1.56,
  frontContact: 0.16,
  rest: 1e-5,
} as const;

interface Step {
  readonly leg: boolean;
  readonly joint: Object3D;
  readonly reader: Interpolant;
  readonly base: Quaternion | Vector3;
}

export interface ChargeStride {
  apply(phase: number, distance: number, reduced: boolean): void;
  restore(): void;
}

function lowerBody(model: Object3D, clip: AnimationClip): Step[] {
  const steps: Step[] = [];
  for (const track of clip.tracks) {
    const { nodeName, propertyName } = PropertyBinding.parseTrackName(track.name);
    const leg: boolean = /^(IK)?(Front|Back)(Shoulder|UpperLeg|LowerLeg|Leg|UpLeg|LowLeg|Foot)[LR]$/.test(nodeName);
    if (!leg && nodeName !== 'Back' && nodeName !== 'Body') continue;
    const joint: Object3D | undefined = model.getObjectByName(nodeName);
    if (joint === undefined) continue;
    const size: number = track.getValueSize();
    if (propertyName === 'quaternion') steps.push({ joint, leg, reader: new QuaternionLinearInterpolant(track.times, track.values, size), base: new Quaternion() });
    else if (propertyName === 'position') steps.push({ joint, leg, reader: new LinearInterpolant(track.times, track.values, size), base: new Vector3() });
  }
  return steps;
}

export function chargeStride(model: Object3D, run: AnimationClip, gaits: readonly GaitClip[]): ChargeStride | null {
  const gait: GaitClip | undefined = gaits.find(({ clip }: GaitClip): boolean => clip === run || clip.name === run.name);
  if (gait === undefined || gait.groundSpeed <= 0 || run.duration <= 0) return null;
  const all: Step[] = lowerBody(model, run);
  if (!all.some((step: Step): boolean => step.leg)) return null;
  const turn: Quaternion = new Quaternion();
  const offset: Vector3 = new Vector3();
  const length: number = run.duration * gait.groundSpeed;
  let applied: readonly Step[] | null = null;
  return {
    apply(phase: number, distance: number, reduced: boolean): void {
      const start: number = easeInOut((phase + CHARGE.preload) / (CHARGE.preload + CHARGE.drive));
      const end: number = easeInOut((1 - phase) / CHARGE.brake);
      const share: number = start * end * Math.min(1, distance / length);
      if (share < CHARGE.rest || applied !== null) return;
      const cycles: number = Math.min(CHARGE.longest, Math.max(CHARGE.shortest, distance / (length * CHARGE.longStride)));
      const position: number = CHARGE.frontContact + (phase - 1) * cycles;
      const time: number = (position - Math.floor(position)) * run.duration;
      applied = all;
      for (const { joint, base, reader, leg } of applied) {
        const weight: number = reduced && !leg ? 0 : share;
        if (base instanceof Quaternion) {
          base.copy(joint.quaternion);
          joint.quaternion.slerp(turn.fromArray(reader.evaluate(time)), weight);
        } else {
          base.copy(joint.position);
          joint.position.lerp(offset.fromArray(reader.evaluate(time)), weight);
        }
      }
    },
    restore(): void {
      if (applied === null) return;
      for (const { joint, base } of applied) {
        if (base instanceof Quaternion) joint.quaternion.copy(base);
        else joint.position.copy(base);
      }
      applied = null;
    },
  };
}

import { type AnimationAction, type Object3D, Quaternion, Vector3 } from 'three';
import { easeInOut } from './motion-blend.ts';
import { soleHeight } from './stride-contact.ts';
import { strideLeg, type StrideLeg } from './stride-leg.ts';
import { STRIKE_ARC, strikeArc } from './strike-arc.ts';
import type { SwordStep } from './sword-reach.ts';

const STEP = {
  stepThrough: {
    rear: { start: 0.49, land: 0.97, outside: 0.1, ahead: -0.56, lift: 0.17 },
    front: { start: 0.18, land: 0.65, outside: -0.3, ahead: 0.51, lift: 0.21 },
    load: 0.19, release: 0.93, sole: 0.006,
  },
  ease: 0.55,
  turn: 0.54,
  catch: 0.92,
  plant: 0.056,
  lift: 0.041,
  cut: 0.85,
  heave: { response: 0.043, release: 0.6, load: 0.8, sole: 0.03, rise: 0.04 },
} as const;

interface Step {
  readonly start: number;
  readonly land: number;
  readonly outside: number;
  readonly ahead: number;
  readonly lift: number;
}

interface Foot {
  readonly ankle: Object3D;
  readonly toe: Object3D;
  readonly leg: StrideLeg;
  readonly previous: Vector3;
  readonly planted: Quaternion;
  readonly sampled: Quaternion;
  guided: boolean;
}

function boot(root: Object3D, side: string): Foot | null {
  const thigh = root.getObjectByName('thigh_' + side);
  const knee = thigh?.getObjectByName('calf_' + side);
  const ankle = knee?.getObjectByName('foot_' + side);
  const toe = ankle?.getObjectByName('ball_' + side);
  if (!thigh || !knee || !ankle || !toe) return null;
  return { ankle, toe, leg: strideLeg(thigh, knee, ankle), previous: new Vector3(), planted: new Quaternion(), sampled: new Quaternion(), guided: false };
}

export interface SwordStride {
  start(action: AnimationAction, windup: number, overhead?: boolean): void;
  track(current: AnimationAction | null, step?: number): void;
  apply(floor: number, remaining: number | undefined, feet: SwordStep | undefined): void;
  restore(): void;
}

export function swordStride(root: Object3D, scale: number): SwordStride | null {
  const left = boot(root, 'l');
  const right = boot(root, 'r');
  if (!left || !right) return null;
  const origin = new Vector3();
  const at = new Vector3();
  const target = new Vector3();
  const pole = new Vector3();
  const side = new Vector3();
  const inverse = new Quaternion();
  const restore = (foot: Foot): void => {
    foot.leg.restore();
    if (foot.guided) foot.ankle.quaternion.copy(foot.sampled);
    foot.guided = false;
  };
  const fitted: boolean = left.toe.parent === left.ankle && right.toe.parent === right.ankle && left.toe.position.y > 0 && right.toe.position.y > 0;
  let leading: Foot = right;
  let active: AnimationAction | null = null;
  let duration: number = 0;
  let overhead: boolean = false;
  let elapsed: number = 0;
  let dt: number = 0;
  const stepThrough = (foot: Foot, floor: number, phase: number, step: Step): void => {
    const load: number = easeInOut(phase / STEP.stepThrough.load);
    const finish: number = easeInOut((phase - STEP.stepThrough.release) / (1 - STEP.stepThrough.release));
    const swing: number = easeInOut((phase - step.start) / (step.land - step.start));
    const parent: Object3D | null = foot.ankle.parent;
    if (parent !== null && swing < 1) {
      foot.sampled.copy(foot.ankle.quaternion);
      parent.getWorldQuaternion(inverse).invert().multiply(foot.planted);
      foot.ankle.quaternion.slerp(inverse, 1 - swing);
      foot.guided = true;
    }
    foot.toe.getWorldPosition(at);
    const sole: number = soleHeight(foot.ankle, foot.toe);
    target.copy(root.position).addScaledVector(side, step.outside * scale).addScaledVector(pole, step.ahead * scale);
    target.lerp(foot.previous, 1 - swing).sub(at);
    target.y = floor - sole + scale * (STEP.stepThrough.sole + 4 * step.lift * swing * (1 - swing));
    foot.leg.place(target, load * (1 - finish), pole);
  };
  const follow = (foot: Foot, floor: number, response: number): void => {
    foot.toe.getWorldPosition(at);
    if (elapsed > dt) {
      const lift: number = easeInOut(((at.y - floor) / scale - STEP.heave.sole) / STEP.heave.rise);
      const weight: number = dt === 0 ? 1 : Math.exp(-dt / (response * (1 + STEP.heave.load * (1 - lift))));
      target.subVectors(foot.previous, at).setY(0);
      foot.leg.place(target, weight, pole);
      foot.toe.getWorldPosition(at);
    }
    foot.previous.copy(at);
  };
  return {
    start(action: AnimationAction, windup: number, heave: boolean = false): void {
      const arc = strikeArc(action.getClip().name);
      overhead = heave && arc === STRIKE_ARC.heave;
      active = windup > 0 && (overhead || arc === STRIKE_ARC.rise || arc === STRIKE_ARC.finish) ? action : null;
      if (active === null) return;
      elapsed = 0;
      duration = windup;
      leading = arc === STRIKE_ARC.finish ? left : right;
      if (!overhead) leading.toe.getWorldPosition(leading.previous);
      else if (fitted) {
        left.toe.getWorldPosition(left.previous);
        right.toe.getWorldPosition(right.previous);
        left.ankle.getWorldQuaternion(left.planted);
        right.ankle.getWorldQuaternion(right.planted);
      }
      origin.copy(root.position);
    },
    track(current: AnimationAction | null, step: number = 0): void {
      if (active !== current) active = null;
      if (active !== null && overhead) {
        dt = step;
        elapsed += step;
      }
    },
    apply(floor: number, remaining: number | undefined, feet: SwordStep | undefined): void {
      if (active === null) return;
      if (!active.enabled || root.position.distanceToSquared(origin) > (STEP.cut * scale) ** 2) {
        active = null;
        return;
      }
      if (overhead) {
        const release: number = easeInOut((elapsed / duration - STEP.heave.release) / (1 - STEP.heave.release));
        if (release >= 1) {
          active = null;
          return;
        }
        pole.set(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y));
        if (fitted) {
          side.set(pole.z, 0, -pole.x);
          stepThrough(left, floor, elapsed / duration, STEP.stepThrough.rear);
          stepThrough(right, floor, elapsed / duration, STEP.stepThrough.front);
          return;
        }
        const response: number = STEP.heave.response * (1 - release);
        follow(left, floor, response);
        follow(right, floor, response);
        return;
      }
      if (remaining === undefined || remaining <= 0 || !feet) {
        active = null;
        return;
      }
      if (feet.weight <= 0) return;
      const phase = Math.max(0, 1 - remaining / duration);
      const advance = phase + STEP.ease * (easeInOut(phase) - phase);
      const catchUp = easeInOut((phase - STEP.turn) / (STEP.catch - STEP.turn));
      leading.toe.getWorldPosition(at);
      const flight = easeInOut((at.y - floor - STEP.plant * scale) / (STEP.lift * scale));
      if (flight <= 0) return;
      target.copy(leading === left ? feet.left : feet.right).lerp(at, catchUp);
      target.lerp(leading.previous, 1 - advance).sub(at).setY(0);
      pole.set(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y));
      leading.leg.place(target, flight, pole);
    },
    restore(): void {
      restore(left);
      restore(right);
    },
  };
}

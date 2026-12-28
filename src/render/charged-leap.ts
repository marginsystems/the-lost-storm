import { Matrix3, Quaternion, Vector3, type Object3D } from 'three';
import { easeInOut } from './motion-blend.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';
import { strideLeg, type StrideLeg } from './stride-leg.ts';

const LEAP = {
  bend: { begin: -1.15, low: -0.18, launch: -0.02, depth: 0.255, drive: 0.155, back: 0.085 },
  spring: { plant: -0.06, catch: 0.32, reach: 0.245, lag: 0.58 },
  torso: { draw: -0.64, wind: 0.76, load: 0.28, push: 0.42, flight: 0.8, return: 0.633, release: 0.857, roll: 0.21, neck: 0.76, split: 0.54 },
  arm: { coil: 0.18, delay: 0.46, raise: 0.26, reach: 0.14 },
  support: { roll: 0.48, push: -0.17, release: 0.2, catch: 0.82, back: 0.52, lift: 0.33, tuck: 0.385 },
  lead: { load: -0.5, draw: -0.295, takeoff: 0.196, extend: 0.57, plant: 0.81, release: 0.935, tuck: 0.18, stride: 0.36, ahead: 0.34, low: 0.67, up: 0.32, out: 0.28 },
  limit: 1e-6,
} as const;

interface Leg {
  readonly toe: Object3D;
  readonly ankle: Object3D;
  readonly ik: StrideLeg;
}

interface Joint {
  readonly bone: Object3D;
  readonly pose: Quaternion;
}

export interface ChargedLeap {
  release(): void;
  apply(yaw: number, phase: number, rise: number): void;
  restore(): void;
}

function leg(hips: Object3D, side: string): Leg | null {
  const thigh = hips.getObjectByName('thigh_' + side);
  const knee = thigh?.getObjectByName('calf_' + side);
  const ankle = knee?.getObjectByName('foot_' + side);
  const toe = ankle?.getObjectByName('ball_' + side);
  if (thigh === undefined || knee === undefined || ankle === undefined || toe?.parent !== ankle) return null;
  return { toe, ankle, ik: strideLeg(thigh, knee, ankle) };
}

function ramp(t: number, a: number, b: number): number {
  return easeInOut((t - a) / (b - a));
}

export function chargedLeap(hips: Object3D, head: Object3D, scale: number): ChargedLeap | null {
  const parent = hips.parent;
  const waist = hips.getObjectByName('spine_01');
  const ribs = waist?.getObjectByName('spine_02');
  const shoulder = ribs?.getObjectByName('upperarm_r');
  const support = leg(hips, 'l');
  const lead = leg(hips, 'r');
  if (!parent || !waist || !ribs || !shoulder || !support || !lead) return null;
  const bones = [waist, ribs, shoulder, head, support.toe, support.ankle].map((bone: Object3D): Joint => ({ bone, pose: new Quaternion() }));
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const ahead = new Vector3();
  const side = new Vector3();
  const shift = new Vector3();
  const planted = new Vector3();
  const pivot = new Vector3();
  const axis = new Vector3();
  const toe = new Vector3();
  const offset = new Vector3();
  const inverse = new Matrix3();
  let applied: boolean = false;
  let anchored: boolean = false;

  const advance = (phase: number): number => {
    const spring = LEAP.spring;
    if (phase <= spring.plant) {
      planted.setFromMatrixPosition(parent.matrixWorld);
      anchored = true;
    }
    if (!anchored || phase >= spring.catch) return 0;
    const distance = offset.setFromMatrixPosition(parent.matrixWorld).sub(planted).dot(ahead);
    return Math.min(scale * spring.reach, Math.max(0, distance));
  };

  const press = (phase: number, travel: number): void => {
    const foot = LEAP.support;
    const stretch = ramp(phase, foot.push, 0);
    const release = ramp(phase, foot.release, foot.catch);
    const pitch = foot.roll * stretch * (1 - release);
    support.toe.getWorldPosition(toe);
    pivot.subVectors(toe, support.ankle.getWorldPosition(offset));
    axis.set(pivot.z, 0, -pivot.x);
    if (axis.lengthSq() < LEAP.limit) return;
    axis.normalize();
    offset.copy(pivot).applyAxisAngle(axis, pitch).negate().add(pivot);
    const trail = ramp(phase, 0, foot.release);
    const fold = ramp(phase, 0, foot.tuck) * (1 - release);
    offset.addScaledVector(ahead, -scale * foot.back * trail * (1 - release) - travel * (1 - trail));
    offset.y += scale * foot.lift * fold;
    offset.addScaledVector(shift, trail - 1);
    support.ik.place(offset, 1);
    turnInWorld(support.ankle, axis, pitch, spare);
    turnInWorld(support.toe, axis, -pitch, spare);
  };

  const drive = (phase: number): void => {
    const knee = LEAP.lead;
    const lift = ramp(phase, knee.draw, knee.takeoff);
    const kick = ramp(phase, knee.takeoff, knee.extend);
    const plant = ramp(phase, knee.extend, knee.plant);
    const weight = ramp(phase, LEAP.bend.begin, knee.load) * (1 - ramp(phase, knee.extend, knee.release));
    const forward = knee.ahead - knee.tuck * lift + knee.stride * (kick - plant);
    const floor = support.toe.getWorldPosition(toe).y;
    hips.getWorldPosition(offset);
    offset.addScaledVector(shift, lift - 1);
    offset.addScaledVector(ahead, scale * forward).addScaledVector(side, -scale * knee.out);
    offset.y = floor + lift * (offset.y + scale * (knee.up * (1 - kick) - knee.low) - floor);
    offset.sub(lead.toe.getWorldPosition(toe));
    lead.ik.place(offset, weight);
  };

  return {
    release(): void {
      anchored = false;
    },
    apply(yaw: number, phase: number, rise: number): void {
      const { bend, torso, arm } = LEAP;
      for (const { bone, pose } of bones) pose.copy(bone.quaternion);
      applied = true;
      ahead.set(Math.sin(yaw), 0, Math.cos(yaw));
      side.set(ahead.z, 0, -ahead.x);
      const pull = ramp(phase, bend.begin, torso.draw);
      const sit = ramp(phase, torso.draw, bend.low);
      const push = ramp(phase, bend.low, bend.launch);
      const tuck = ramp(phase, bend.launch, torso.push);
      const commit = ramp(phase, torso.return, torso.release);
      const low = ramp(phase, bend.begin, bend.low) * (1 - push);
      const transfer = push * (1 - tuck);
      parent.updateWorldMatrix(true, false);
      const travel = advance(phase);
      const drag = travel * LEAP.spring.lag * (1 - ramp(phase, 0, LEAP.spring.catch));
      shift.copy(ahead).multiplyScalar(scale * (bend.drive * transfer - bend.back * low) - drag);
      shift.y = -scale * bend.depth * low;
      inverse.setFromMatrix4(parent.matrixWorld).invert();
      hips.position.add(offset.copy(shift).applyMatrix3(inverse));
      press(phase, travel);
      drive(phase);
      hips.position.add(offset.set(0, rise * scale, 0).applyMatrix3(inverse));
      const pitch = (torso.wind * pull + torso.load * sit + (torso.flight - torso.wind - torso.load) * tuck) * (1 - commit);
      const lag = (arm.coil * pull + arm.delay * transfer - arm.raise * tuck) * (1 - commit);
      turnInWorld(waist, ahead, torso.roll * pull * (1 - commit), spare);
      turnInWorld(waist, side, pitch * torso.split, spare);
      turnInWorld(ribs, side, pitch * (1 - torso.split), spare);
      turnInWorld(head, side, -pitch * torso.neck, spare);
      turnInWorld(shoulder, side, -lag, spare);
      turnInWorld(shoulder, ahead, arm.reach * pull * (1 - commit), spare);
    },
    restore(): void {
      if (!applied) return;
      support.ik.restore();
      lead.ik.restore();
      for (const { bone, pose } of bones) bone.quaternion.copy(pose);
      applied = false;
    },
  };
}

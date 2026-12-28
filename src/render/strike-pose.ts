import { Matrix3, Quaternion, Vector3, type Object3D } from 'three';
import type { BodyJoints } from './body-joints.ts';
import { easeInOut } from './motion-blend.ts';
import { turnInWorld, type TurnSpare } from './root-turn.ts';
import { strideLeg, type StrideLeg } from './stride-leg.ts';
import { strikeArc, type StrikeArc } from './strike-arc.ts';
import { createStrikeGuard, type StrikeGuard } from './strike-guard.ts';
import { chargedLeap, type ChargedLeap } from './charged-leap.ts';

const POSE = {
  handover: 0.072,
  attackPeak: 0.48,
  drawEnd: 0.91,
  dragPeak: 0.69,
  trailPeak: 0.32,
  release: 0.32,
  chestCounter: 0.78,
  balance: 0.82,
  follow: 0.58,
  lift: 0.45,
  launch: { peak: 0.34, high: 0.22, back: 0.27 },
  land: { peak: 0.62, high: 0.1, ahead: 0.18 },
  counterSwing: 0.15,
  lowGuard: { shortest: 0.55, draw: 0.19, turn: 0.32, lift: 0.26, angle: 0.56 },
  tracking: { response: 13, start: 0.75, commit: 0.93, maximum: 0.48, share: 0.85 },
  dip: 0.48,
  settle: 0.25,
  preload: 0.29,
  nearFloor: 0.23,
  crush: 0.69,
  push: 0.48,
  recovery: 0.13,
  tilt: 0.12,
  idle: 1e-5,
  pack: 0.18,
  bound: {
    load: 0.47, push: 0.68, depth: 0.084, lean: 0.43,
    height: 0.19, back: 0.25, pitch: 0.28, pull: 0.31, reach: 0.25,
    launch: 0.22, crest: 0.47, unfold: 0.74, release: 0.94,
    plant: 0.82, stretch: 0.42, sweep: 0.38, tuck: 0.27, bend: 0.17,
    kick: 0.34, gather: 0.145, heel: 0.16,
  },
} as const;

const UP: Vector3 = new Vector3(0, 1, 0);

interface Bend {
  readonly bone: Object3D;
  readonly base: Quaternion;
}

interface Load {
  sink: number;
  rise: number;
  twist: number;
  tilt: number;
  sweep: number;
  drop: number;
}

export interface StrikePose {
  start(name: string, windup: number, recovery: number, enemy: boolean): void;
  apply(dt: number, yaw: number, leap: number | undefined, enabled: boolean, playing: boolean, seen?: boolean, bearing?: number): void;
  restore(): void;
  reset(): void;
}

function pulse(t: number, peak: number): number {
  return easeInOut(t < peak ? t / peak : (1 - t) / (1 - peak));
}

function leg(hips: Object3D, side: string): StrideLeg | null {
  const thigh: Object3D | undefined = hips.getObjectByName('thigh_' + side);
  const knee: Object3D | undefined = thigh?.getObjectByName('calf_' + side);
  const foot: Object3D | undefined = knee?.getObjectByName('foot_' + side);
  return thigh === undefined || knee === undefined || foot === undefined ? null : strideLeg(thigh, knee, foot);
}

function bend(bone: Object3D): Bend {
  return { bone, base: new Quaternion() };
}

function empty(): Load {
  return { sink: 0, rise: 0, twist: 0, tilt: 0, sweep: 0, drop: 0 };
}

export function createStrikePose({ hips, upperChest, head }: BodyJoints, scale: number, stood: number): StrikePose | null {
  if (hips?.name !== 'pelvis' || upperChest === undefined || head === undefined) return null;
  const right: Object3D | undefined = upperChest.getObjectByName('lowerarm_r');
  const left: Object3D | undefined = upperChest.getObjectByName('upperarm_l');
  if (right === undefined || left === undefined) return null;
  const torso: Bend = bend(upperChest);
  const counter: Bend = bend(head);
  const blade: Bend = bend(right);
  const offhand: Bend = bend(left);
  const guard: StrikeGuard | null = createStrikeGuard(hips, head);
  const limbs: readonly Bend[] = [torso, counter, blade, offhand];
  const side: Vector3 = new Vector3();
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  const inverse: Matrix3 = new Matrix3();
  const base: Vector3 = new Vector3();
  const shift: Vector3 = new Vector3();
  const plant: Vector3 = new Vector3();
  const ankle: Vector3 = new Vector3();
  const leadFoot: Object3D | undefined = hips.getObjectByName('foot_l');
  const trailFoot: Object3D | undefined = hips.getObjectByName('foot_r');
  const load: Load = empty();
  const from: Load = empty();
  let front: StrideLeg | null = null;
  let rear: StrideLeg | null = null;
  let applied: boolean = false;
  let arc: StrikeArc | null = null;
  let elapsed: number = 0;
  let contact: number = 0;
  let settle: number = 0;
  let blend: number = 0;
  let intensity: number = 1;
  let airborne: boolean = false;
  let heaving: boolean = false;
  let sweeping: boolean = false;
  let leapPose: ChargedLeap | null | undefined;
  let tracking: number = 0;
  const restore = (): void => {
    if (!applied) return;
    leapPose?.restore();
    for (const limb of limbs) limb.bone.quaternion.copy(limb.base);
    guard?.restore();
    hips.position.copy(base);
    front?.restore();
    rear?.restore();
    applied = false;
  };
  const reset = (): void => {
    restore();
    leapPose?.release();
    arc = null;
    airborne = false;
    load.sink = load.rise = load.twist = load.tilt = load.sweep = load.drop = 0;
  };
  const place = (yaw: number, phase: number, leap: number | undefined): void => {
    if (Math.max(Math.abs(load.twist), Math.abs(load.tilt), Math.abs(load.sweep), Math.abs(load.drop), load.sink, load.rise) <= POSE.idle) return;
    applied = true;
    for (const limb of limbs) limb.base.copy(limb.bone.quaternion);
    base.copy(hips.position);
    guard?.turn(phase, yaw);
    if (heaving && leap !== undefined && leapPose === undefined) leapPose = chargedLeap(hips, head, scale);
    if (heaving && leap !== undefined && leapPose && (leap < POSE.bound.release || load.sink === 0)) {
      leapPose.apply(yaw, leap, load.rise);
    } else if (hips.parent !== null && (load.sink > 0 || load.rise > 0)) {
      hips.parent.updateWorldMatrix(true, false);
      inverse.setFromMatrix4(hips.parent.matrixWorld).invert();
      const low: number = load.sink * scale;
      const push: number = low * POSE.push;
      plant.set(Math.sin(yaw) * push, low, Math.cos(yaw) * push);
      shift.copy(plant).negate().applyMatrix3(inverse);
      hips.position.add(shift);
      if (low > 0) {
        front ??= leg(hips, 'l');
        rear ??= leg(hips, 'r');
        const supported: boolean = front?.place(plant, 1) === true;
        if (heaving && leap !== undefined && leadFoot !== undefined && trailFoot !== undefined && supported) {
          const lifted: number = trailFoot.getWorldPosition(ankle).y + low - leadFoot.getWorldPosition(ankle).y;
          plant.y -= Math.max(0, lifted) * POSE.bound.plant * pulse(1 + leap / POSE.bound.load, POSE.bound.push);
        }
        if (!supported || rear?.place(plant, 1) !== true) {
          front?.restore();
          rear?.restore();
          hips.position.copy(base);
        }
      }
      if (leap !== undefined && leap > 0 && leap < 1 && low === 0) {
        const tuck: number = scale * pulse(leap, POSE.launch.peak);
        const lead: number = scale * pulse(leap, POSE.land.peak);
        front ??= leg(hips, 'l');
        rear ??= leg(hips, 'r');
        const bound = POSE.bound;
        const drive: number = heaving ? scale * pulse(leap / bound.crest, bound.crest) : 0;
        const gather: number = heaving ? scale * pulse(leap / bound.release, bound.crest) : 0;
        const reach: number = heaving ? scale * pulse((leap - bound.crest) / (bound.release - bound.crest), bound.launch / bound.crest) : 0;
        const leftStride: number = POSE.land.ahead * lead - bound.stretch * drive - bound.sweep * reach;
        const rightStride: number = -POSE.launch.back * tuck + bound.kick * (drive + reach);
        front?.place(plant.set(Math.sin(yaw) * leftStride, POSE.land.high * lead + bound.tuck * drive + bound.bend * gather, Math.cos(yaw) * leftStride), 1);
        rear?.place(plant.set(Math.sin(yaw) * rightStride, POSE.launch.high * tuck + bound.gather * gather - bound.heel * reach, Math.cos(yaw) * rightStride), 1);
      }
      if (load.rise > 0) hips.position.add(shift.set(0, load.rise * scale, 0).applyMatrix3(inverse));
    }
    side.set(Math.cos(yaw), 0, -Math.sin(yaw));
    turnInWorld(torso.bone, UP, load.twist, spare);
    turnInWorld(torso.bone, side, load.tilt, spare);
    turnInWorld(counter.bone, UP, -load.twist * POSE.chestCounter, spare);
    turnInWorld(counter.bone, side, -load.tilt * POSE.chestCounter, spare);
    turnInWorld(blade.bone, UP, load.sweep, spare);
    turnInWorld(blade.bone, side, load.drop, spare);
    turnInWorld(offhand.bone, UP, -load.twist * POSE.balance, spare);
    guard?.look(yaw);
  };
  return {
    restore,
    reset,
    start(name: string, windup: number, recovery: number, enemy: boolean): void {
      const next: StrikeArc | null = strikeArc(name);
      if (next === null || windup <= 0) {
        reset();
        return;
      }
      Object.assign(from, load);
      leapPose?.release();
      guard?.start(name, enemy, windup);
      heaving = enemy && name === 'Sword_Slam_Charged';
      sweeping = enemy && name === 'Sword_Sweep' && windup >= POSE.lowGuard.shortest;
      arc = next;
      airborne = false;
      elapsed = 0;
      tracking = 0;
      contact = windup;
      settle = Math.min(POSE.release, Math.max(POSE.recovery, recovery));
      blend = Math.min(POSE.handover, windup * POSE.attackPeak);
      intensity = enemy ? 1 + POSE.pack * Math.sin(stood * Math.PI * 2) : 1;
    },
    apply(dt: number, yaw: number, leap: number | undefined, enabled: boolean, playing: boolean, seen: boolean = true, bearing: number = 0): void {
      if (arc === null) return;
      if (!playing || !enabled) {
        reset();
        return;
      }
      elapsed += dt;
      if (!seen) return;
      const t: number = elapsed / contact;
      const carry: number = 1 - easeInOut(elapsed / blend);
      const draw: number = pulse(t / POSE.drawEnd, POSE.attackPeak);
      const lag: number = pulse(t, POSE.dragPeak);
      const after: number = (elapsed - contact) / settle;
      const follow: number = pulse(after, POSE.trailPeak);
      const leapTime: number | undefined = arc.drop ? leap : undefined;
      if (leapTime !== undefined && leapTime >= 0) airborne = true;
      const spring: number = leapTime === undefined ? draw : pulse(1 + leapTime / POSE.preload, 1 - POSE.nearFloor);
      const flight: number = leapTime === undefined ? 0 : Math.sin(Math.PI * Math.min(1, Math.max(0, leapTime)));
      load.rise = from.rise * carry + POSE.lift * flight;
      load.sink = from.sink * carry + arc.sink * intensity * (spring + (arc.drop ? POSE.crush : POSE.dip) * follow);
      load.twist = from.twist * carry + arc.draw * intensity * (draw - follow * POSE.follow);
      if (bearing !== 0 || tracking !== 0) {
        const aim = POSE.tracking;
        if (t < aim.commit) {
          const desired: number = Math.max(-aim.maximum, Math.min(aim.maximum, Math.sin(bearing) * aim.share));
          tracking += (desired - tracking) * -Math.expm1(-aim.response * dt);
        }
        load.twist += tracking * easeInOut((t - aim.start) / (aim.commit - aim.start)) * (1 - easeInOut(after));
      }
      const drag: number = arc.wrist * (lag - follow * POSE.follow);
      load.sweep = from.sweep * carry + (arc.drop ? 0 : drag);
      load.drop = from.drop * carry + (arc.drop ? drag : 0);
      if (sweeping) {
        const low = POSE.lowGuard;
        load.drop += low.angle * easeInOut(t / low.draw) * (1 - easeInOut((t - low.turn) / low.lift));
      }
      load.tilt = from.tilt * carry + POSE.tilt * ((arc.drop ? -spring + flight * POSE.settle : 0) + (airborne ? POSE.crush : POSE.dip) * follow);
      if (leapTime !== undefined) load.tilt += POSE.counterSwing * flight * (2 * leapTime - 1);
      if (heaving && leapTime !== undefined) {
        const bound = POSE.bound;
        const crouch: number = pulse(1 + leapTime / bound.load, bound.push);
        const toss: number = pulse(leapTime / bound.release, bound.crest);
        const cast: number = pulse((leapTime - bound.crest) / (bound.release - bound.crest), bound.unfold);
        load.sink += bound.depth * crouch;
        load.rise += bound.height * toss;
        load.tilt += bound.lean * crouch - bound.back * toss + bound.pitch * cast;
        load.twist += bound.pull * (cast - toss);
        load.drop += bound.reach * (crouch - toss);
      }
      place(yaw, t, leapTime);
    },
  };
}

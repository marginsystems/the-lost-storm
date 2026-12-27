import { type AnimationClip, type Object3D, Vector3 } from 'three';
import { angleBetween } from '../../sim/world/movement.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { bladeSamples, heldBlade, type Blade } from './blade-sampler.ts';
import { gaitClip, idleClip } from './actor-clips.ts';
import { easeInOut } from './motion-blend.ts';
import type { RigInstance } from './character-loader.ts';
import { coastSpin, releaseYaw, type SpinRelease } from './spin-pace.ts';

const BRAKE = {
  keep: 0.12,
  speed: 18,
  forearm: 0.48,
  minRadius: 0.19,
  samples: 12,
  margin: 0.10,
  steer: 15,
  align: 0.30,
} as const;

interface Recovery {
  readonly idle: AnimationClip;
  readonly rest: number;
  readonly stride: number;
}

const recovery = new WeakMap<Object3D, Recovery>();

function recoveryAngles(rig: RigInstance, blade: Blade): Recovery {
  const idle: AnimationClip = idleClip(rig);
  const known: Recovery | undefined = recovery.get(blade.holder);
  if (known?.idle === idle) return known;
  const tip = bladeSamples(rig, blade, idle, [0])[0]?.tip;
  const rest: number = tip === undefined ? 0 : Math.atan2(tip.x, tip.z);
  let stride: number = rest;
  for (const gait of rig.clips.gaits) {
    const clip: AnimationClip = gaitClip(rig, gait);
    const times: number[] = Array.from({ length: BRAKE.samples }, (_: unknown, i: number): number => i * clip.duration / BRAKE.samples);
    for (const frame of bladeSamples(rig, blade, clip, times)) {
      stride = Math.min(stride, rest + angleBetween(rest, Math.atan2(frame.tip.x, frame.tip.z)));
    }
  }
  const angles: Recovery = { idle, rest: rest - BRAKE.margin, stride: stride - BRAKE.margin };
  recovery.set(blade.holder, angles);
  return angles;
}

interface Course {
  readonly release: SpinRelease;
  destination: number;
  planned: number;
  share: number;
}

function advance(course: Course, yaw: number, facing: number, dt: number): number {
  const { release, destination, planned } = course;
  const authority: number = easeInOut((release.duration - release.elapsed) / BRAKE.align);
  const change: number = angleBetween(destination, facing);
  const limit: number = BRAKE.steer * dt * authority;
  course.destination = Math.max(yaw, destination + Math.min(limit, Math.max(-limit, change)));
  course.planned = releaseYaw(release, dt);
  const remaining: number = Math.max(Number.EPSILON, release.start + release.distance - planned);
  course.share = release.elapsed >= release.duration ? 1 : Math.min(1, Math.max(0, (course.planned - planned) / remaining));
  return yaw + (course.destination - yaw) * course.share;
}

interface BladeBrake {
  readonly clearance: number;
  step(course: Course, before: number, dt: number, foot: ReadonlyVec2, walking: boolean): number;
}

function bladeBrake(rig: RigInstance, origin: ReadonlyVec2): BladeBrake | null {
  const blade: Blade | null = heldBlade(rig);
  if (blade === null) return null;
  const { rest, stride } = recoveryAngles(rig, blade);
  const { holder, tip } = blade;
  const root = rig.root;
  const point = new Vector3();
  const bearing = (foot: ReadonlyVec2): number | null => {
    holder.updateWorldMatrix(true, false);
    point.copy(tip).applyMatrix4(holder.matrixWorld);
    root.parent?.worldToLocal(point);
    const x: number = point.x - foot.x;
    const z: number = point.z - foot.z;
    if (Math.hypot(x, z) < BRAKE.minRadius) return null;
    return Math.atan2(x, z) - root.rotation.y;
  };
  let last: number | null = bearing(origin);
  return {
    clearance: last === null ? 0 : Math.max(0, angleBetween(rest, last)),
    step(course: Course, before: number, dt: number, foot: ReadonlyVec2, walking: boolean): number {
      const aim: number = root.rotation.y;
      const { release, destination, share } = course;
      if (release.elapsed >= release.duration || rig.inHands?.().includes(holder) !== true) return aim;
      if (dt <= 0) return before;
      const now: number | null = bearing(foot);
      const sweep: number = now === null || last === null ? 0 : angleBetween(last, now);
      last = now;
      const travel: number = aim - before;
      const goal: number = walking ? stride : rest;
      const arc: number = now === null ? travel : travel + angleBetween(now - sweep, goal) * share;
      const finish: number = easeInOut((release.elapsed - BRAKE.forearm) / (release.duration - BRAKE.forearm));
      const projected: number = Math.max(travel * BRAKE.keep, arc - sweep);
      const wanted: number = projected + finish * (travel - projected);
      const yaw: number = Math.max(before - sweep, Math.min(destination, before + Math.min(wanted, Math.max(travel, BRAKE.speed * dt))));
      const turn: number = yaw - aim;
      const x: number = root.position.x - foot.x;
      const z: number = root.position.z - foot.z;
      root.position.x = foot.x + x * Math.cos(turn) + z * Math.sin(turn);
      root.position.z = foot.z + z * Math.cos(turn) - x * Math.sin(turn);
      root.rotation.y = yaw;
      return yaw;
    },
  };
}

export interface SpinBrake {
  active: boolean;
  velocity: number;
  offset(): Vector3;
  prepare(): void;
  start(turned: number): void;
  remember(at: ReadonlyVec2, turned: number, dt: number): void;
  turn(yaw: number, facing: number, dt: number): number;
  settle(yaw: number, before: number, dt: number, foot: ReadonlyVec2, walking: boolean): number;
}

export function createSpinBrake(rig: RigInstance, settled: () => void): SpinBrake {
  const origin = { x: 0, z: 0 };
  let spin: number = 0;
  let course: Course | null = null;
  let brake: BladeBrake | null = null;
  const coast: SpinBrake = {
    active: false,
    velocity: 0,
    offset(): Vector3 {
      return new Vector3(rig.root.position.x - origin.x, 0, rig.root.position.z - origin.z);
    },
    prepare(): void {
      spin = 0;
      coast.velocity = 0;
      origin.x = rig.root.position.x;
      origin.z = rig.root.position.z;
      const held: Blade | null = heldBlade(rig);
      if (held !== null) recoveryAngles(rig, held);
    },
    remember(at: ReadonlyVec2, turned: number, dt: number): void {
      origin.x = at.x;
      origin.z = at.z;
      if (dt > 0) coast.velocity = Math.max(0, (turned - spin) / dt);
      spin = turned;
    },
    start(turned: number): void {
      spin = turned;
      course = null;
      brake = bladeBrake(rig, origin);
      coast.active = true;
    },
    turn(yaw: number, facing: number, dt: number): number {
      if (dt <= 0) return yaw;
      if (course === null) {
        const release: SpinRelease = coastSpin(yaw, facing, spin, brake?.clearance);
        course = { release, destination: yaw + release.distance, planned: yaw, share: 0 };
      }
      const next: number = advance(course, yaw, facing, dt);
      if (course.release.elapsed >= course.release.duration) {
        coast.active = false;
        settled();
      }
      return next;
    },
    settle(yaw: number, before: number, dt: number, foot: ReadonlyVec2, walking: boolean): number {
      origin.x = foot.x;
      origin.z = foot.z;
      const shown: number = course === null || brake === null ? yaw : brake.step(course, before, dt, foot, walking);
      if (dt > 0) coast.velocity = Math.max(0, (shown - before) / dt);
      return shown;
    },
  };
  return coast;
}

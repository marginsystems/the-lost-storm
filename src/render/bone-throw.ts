import { Vector3 } from 'three';
import type { Chance } from './actor-clips.ts';
import type { Blow } from './body-recoil.ts';

export const BONE_THROW = {
  gravity: 11.5,
  push: { least: 0.35, most: 1.7 },
  up: { least: 0.5, most: 2.1 },
  apart: 0.8,
  aside: 0.75,
  uneven: [0.6, 1.25],
  tumble: 1.5,
  roll: 7,
  tall: 1.7,
  low: 0.25,
  bounce: 0.3,
  quiet: 0.8,
  grip: 8,
  rounds: 2,
  ease: 0.22,
  still: 0.07,
  calm: 0.15,
  longest: 2.6,
  longestStep: 1 / 60,
  shortestStep: 1 / 480,
} as const;

export interface BoneEnd {
  readonly at: Vector3;
  readonly speed: Vector3;
  readonly from: number;
}

export interface ThrownBone {
  readonly ends: readonly [BoneEnd, BoneEnd];
  readonly length: number;
  readonly thick: number;
  roll: number;
  touching: boolean;
  quietFor: number;
  age: number;
  owed: number;
}

export interface ThrowFrom {
  readonly x: number;
  readonly z: number;
  readonly floor: number;
  readonly size: number;
}

const before: readonly [Vector3, Vector3] = [new Vector3(), new Vector3()];
const along: Vector3 = new Vector3();

function between([from, to]: readonly [number, number], chance: Chance): number {
  return from + (to - from) * chance();
}

function either(most: number, chance: Chance): number {
  return between([-most, most], chance);
}

export function throwBone(a: Vector3, b: Vector3, thick: number, body: ThrowFrom, blow: Blow | null, chance: Chance): ThrownBone {
  const { apart, aside, low, push, tall, tumble, uneven, up } = BONE_THROW;
  const middle: Vector3 = a.clone().add(b).multiplyScalar(0.5);
  const high: number = low + (1 - low) * Math.min(1, Math.max(0, (middle.y - body.floor) / (tall * body.size)));
  const strength: number = Math.min(1, Math.max(0, blow?.strength ?? 0));
  const shove: number = (push.least + (push.most - push.least) * strength) * high * between(uneven, chance);
  const outward: Vector3 = new Vector3(middle.x - body.x, 0, middle.z - body.z).multiplyScalar(apart / Math.max(BONE_THROW.still, body.size));
  const speed: Vector3 = new Vector3((blow?.x ?? 0) * shove, (up.least + (up.most - up.least) * strength) * high * between(uneven, chance), (blow?.z ?? 0) * shove).add(outward);
  speed.x += either(aside, chance) * high;
  speed.z += either(aside, chance) * high;
  const spin: Vector3 = new Vector3(either(tumble, chance), either(tumble, chance), either(tumble, chance)).multiplyScalar(high);
  return {
    ends: [
      { at: a.clone(), speed: speed.clone().sub(spin), from: a.y - body.floor },
      { at: b.clone(), speed: speed.clone().add(spin), from: b.y - body.floor },
    ],
    length: a.distanceTo(b),
    thick,
    roll: either(BONE_THROW.roll, chance) * high,
    touching: false,
    quietFor: 0,
    age: 0,
    owed: 0,
  };
}

export function boneRests({ age, quietFor }: ThrownBone): boolean {
  return quietFor >= BONE_THROW.calm || age >= BONE_THROW.longest;
}

function hold({ ends: [a, b], length }: ThrownBone): void {
  const now: number = along.subVectors(b.at, a.at).length();
  if (now === 0) return;
  along.multiplyScalar((now - length) / now / 2);
  a.at.add(along);
  b.at.sub(along);
}

function groundUnder({ thick, age }: ThrownBone, end: BoneEnd, floor: number): number {
  const lifted: number = Math.min(1, age / BONE_THROW.ease);
  const start: number = Math.min(thick, end.from);
  return floor + start + (thick - start) * lifted;
}

function stepOnce(bone: ThrownBone, dt: number, floor: number): void {
  const { bounce, gravity, grip, quiet, rounds, still } = BONE_THROW;
  bone.age += dt;
  bone.touching = false;
  const hit: [boolean, boolean] = [false, false];
  const falling: [number, number] = [0, 0];
  for (const [index, end] of bone.ends.entries()) {
    end.speed.y -= gravity * dt;
    falling[index === 0 ? 0 : 1] = end.speed.y;
    before[index]?.copy(end.at);
    end.at.addScaledVector(end.speed, dt);
  }
  for (let round: number = 0; round < rounds; round += 1) {
    hold(bone);
    for (const [index, end] of bone.ends.entries()) {
      const ground: number = groundUnder(bone, end, floor);
      if (end.at.y > ground) continue;
      end.at.y = ground;
      hit[index === 0 ? 0 : 1] = true;
      bone.touching = true;
    }
  }
  const slowed: number = Math.exp(-grip * dt);
  let fastest: number = 0;
  for (const [index, end] of bone.ends.entries()) {
    const last: Vector3 | undefined = before[index];
    if (last !== undefined) end.speed.subVectors(end.at, last).divideScalar(dt);
    if (hit[index === 0 ? 0 : 1]) {
      const landing: number = falling[index === 0 ? 0 : 1];
      end.speed.x *= slowed;
      end.speed.z *= slowed;
      end.speed.y = landing < -quiet ? -landing * bounce : 0;
    }
    fastest = Math.max(fastest, end.speed.length());
  }
  if (bone.touching) bone.roll *= slowed;
  bone.quietFor = fastest < still && Math.abs(bone.roll) < still ? bone.quietFor + dt : 0;
}

export function stepBone(bone: ThrownBone, dt: number, floor: number): void {
  bone.owed += dt;
  if (bone.owed < BONE_THROW.shortestStep) return;
  const steps: number = Math.ceil(bone.owed / BONE_THROW.longestStep);
  const each: number = bone.owed / steps;
  bone.owed = 0;
  for (let step: number = 0; step < steps && !boneRests(bone); step += 1) stepOnce(bone, each, floor);
}

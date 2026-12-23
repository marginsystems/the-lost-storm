import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { BONE_THROW, boneRests, stepBone, throwBone } from './bone-throw.ts';
import type { ThrowFrom, ThrownBone } from './bone-throw.ts';

const FRAME: number = 1 / 60;
const THICK: number = 0.04;
const FLOOR: number = 0.5;
const BODY: ThrowFrom = { x: 0, z: 0, floor: FLOOR, size: 1 };

function seeded(): () => number {
  let seed: number = 7;
  return (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function shin(strength: number, chance: () => number = seeded()): ThrownBone {
  return throwBone(new Vector3(0.1, FLOOR + 1.6, 0), new Vector3(0.1, FLOOR + 1.2, 0), THICK, BODY, { x: 1, z: 0, strength }, chance);
}

function middleX({ ends: [a, b] }: ThrownBone): number {
  return (a.at.x + b.at.x) / 2;
}

function settle(bone: ThrownBone): number {
  let frames: number = 0;
  while (!boneRests(bone) && frames < 600) {
    stepBone(bone, FRAME, FLOOR);
    frames += 1;
  }
  return frames * FRAME;
}

void test('a loose bone falls, tips over and lies flat on the floor with its length kept', (): void => {
  const bone: ThrownBone = shin(0.5);
  const seconds: number = settle(bone);
  const [a, b] = bone.ends;
  assert.ok(seconds < BONE_THROW.longest, String(seconds));
  for (const { at } of [a, b]) assert.ok(Math.abs(at.y - FLOOR - THICK) < 0.01, String(at.y));
  assert.ok(Math.abs(a.at.distanceTo(b.at) - 0.4) < 0.01);
});

void test('a bone is thrown the way the blow went, and a hard blow throws it further', (): void => {
  const [soft, hard]: readonly [ThrownBone, ThrownBone] = [shin(0), shin(1)];
  settle(soft);
  settle(hard);
  assert.ok(middleX(hard) > middleX(soft) + 0.3, `${middleX(soft)} ${middleX(hard)}`);
});

void test('no bone jumps on the first frame, not even one that starts inside the floor', (): void => {
  const bone: ThrownBone = throwBone(new Vector3(0, FLOOR, 0), new Vector3(0, FLOOR, 0.2), THICK, BODY, null, seeded());
  const [start] = bone.ends;
  const from: Vector3 = start.at.clone();
  stepBone(bone, FRAME, FLOOR);
  assert.ok(start.at.distanceTo(from) < 0.02, String(start.at.distanceTo(from)));
});

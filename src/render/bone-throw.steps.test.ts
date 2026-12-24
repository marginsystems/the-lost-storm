import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { createRng } from '../../sim/rng.ts';
import type { Rng } from '../../sim/rng.ts';
import { boneRests, stepBone, throwBone } from './bone-throw.ts';
import type { ThrownBone } from './bone-throw.ts';

const THROWS: number = 40;
const LONGEST: number = 5;
const FASTEST: number = 9;
const LEEWAY: number = 0.12;

const FRAMES: Readonly<Record<string, number>> = {
  'a hair over a sixtieth': 1 / 60 + 0.000001,
  'a late frame': 1 / 60 + 0.00002,
  'a fast screen': 1 / 144,
  'a slow machine': 1 / 20,
  'a hit stop': 0.0001,
};

interface Throws {
  readonly reach: number;
  readonly fastest: number;
  readonly resting: number;
}

function throwAll(frame: number): Throws {
  let [reach, fastest, resting]: [number, number, number] = [0, 0, 0];
  for (let seed: number = 1; seed <= THROWS; seed += 1) {
    const rng: Rng = createRng(seed);
    const bone: ThrownBone = throwBone(new Vector3(0.1, 1.2, 0), new Vector3(0.1, 0.8, 0.05), 0.04, { x: 0, z: 0, floor: 0, size: 1 }, { x: 1, z: 0, strength: 1 }, (): number => rng.next());
    for (let time: number = 0; time < LONGEST && !boneRests(bone); time += frame) {
      stepBone(bone, frame, 0);
      fastest = Math.max(fastest, ...bone.ends.map(({ speed }): number => speed.length()));
    }
    const [{ at }] = bone.ends;
    reach += Math.hypot(at.x, at.z) / THROWS;
    if (bone.age < LONGEST / 2 && boneRests(bone)) resting += 1;
  }
  return { reach, fastest, resting };
}

void test('a bone flies as far and settles as calmly at any frame rate, with no kick from a frame that is a little late', (): void => {
  const even: Throws = throwAll(1 / 60);
  for (const [name, frame] of Object.entries(FRAMES)) {
    const { fastest, reach, resting }: Throws = throwAll(frame);
    assert.ok(fastest < FASTEST, `${name}: ${fastest} m/s`);
    assert.ok(Math.abs(reach - even.reach) < even.reach * LEEWAY, `${name}: ${reach} m against ${even.reach} m`);
    assert.equal(resting, THROWS, name);
  }
});

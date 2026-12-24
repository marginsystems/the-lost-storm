import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { draped, wornNear, wornShares, type Drape, type Shares, type WornFace, type WornPoint } from './mage-worn-parts.ts';

const PLAN: Drape = { half: 0.03, low: 1.05, high: 1.11, top: [1.18, 1.21], front: [0.03, 0.06], free: [0.007, 0.018] };
const BELLY: number = 1.08;
const HANGING: number = 0.03;
const MILLIMETRE: number = 0.001;

function skin({ x, y }: Vector3): Shares {
  if (y < BELLY) return new Map<string, number>([['spine', 1]]);
  return new Map<string, number>([[x >= 0 ? 'left' : 'right', 1]]);
}

function shareOf(at: Vector3, joint: string, far: number = HANGING): number {
  return draped(skin, (): number => far, PLAN)(at).get(joint) ?? 0;
}

function acrossAt(x: number): number {
  return shareOf(new Vector3(x, 1.13, 0.1), 'left');
}

function downAt(y: number): number {
  return shareOf(new Vector3(0.05, y, 0.1), 'left');
}

function offAt(far: number): number {
  return shareOf(new Vector3(0, 1.13, 0.1), 'right', far);
}

function lost(): number {
  throw new Error('Nothing worn near');
}

function corner(joint: string, x: number, z: number): WornPoint {
  return { at: new Vector3(x, 1, z), shares: new Map<string, number>([[joint, 1]]) };
}

void test('cloth that lies on her moves with the skin right under it', (): void => {
  for (const at of [new Vector3(0.01, 1.13, 0.1), new Vector3(-0.02, 1.1, 0.1), new Vector3(0.06, 1.075, 0.1)]) assert.deepEqual([...draped(skin, (): number => PLAN.free[0], PLAN)(at)], [...skin(at)]);
});

void test('cloth that hangs from one side to the other goes along with both, and nothing jumps in the middle', (): void => {
  assert.ok(Math.abs(acrossAt(0) - 0.5) < 1e-9);
  assert.equal(acrossAt(PLAN.half), 1);
  assert.equal(acrossAt(-PLAN.half), 0);
  for (let step: number = -40; step < 40; step += 1) assert.ok(Math.abs(acrossAt((step + 1) * MILLIMETRE) - acrossAt(step * MILLIMETRE)) < 0.017, `at ${step} mm`);
});

void test('cloth that hangs from the bust to the belt lets go of the bust bit by bit on the way down', (): void => {
  assert.deepEqual([skin(new Vector3(0.05, BELLY - MILLIMETRE, 0.1)).get('left') ?? 0, skin(new Vector3(0.05, BELLY, 0.1)).get('left')], [0, 1]);
  assert.equal(downAt(PLAN.low), 0);
  assert.ok(Math.abs(downAt((PLAN.low + PLAN.high) / 2) - 0.5) < 1e-9);
  assert.equal(downAt(PLAN.high), 1);
  for (let y: number = PLAN.low; y < PLAN.high; y += MILLIMETRE) assert.ok(downAt(y + MILLIMETRE) - downAt(y) < 0.018 && downAt(y + MILLIMETRE) >= downAt(y) - 1e-9, `at ${y}`);
});

void test('between lying on her and hanging free the hold changes smoothly', (): void => {
  assert.equal(offAt(PLAN.free[0]), 0);
  assert.equal(offAt(PLAN.free[1]), 0.5);
  for (let far: number = 0; far < HANGING; far += MILLIMETRE) assert.ok(offAt(far + MILLIMETRE) >= offAt(far) && offAt(far + MILLIMETRE) - offAt(far) < 0.08, `at ${far}`);
});

void test('her back, her shoulders and all below the belt keep their own hold, without looking for her skin', (): void => {
  for (const at of [new Vector3(0.01, 1.13, 0.03), new Vector3(0.01, 1.13, -0.1), new Vector3(0.01, 1.21, 0.1), new Vector3(0.01, 1.04, 0.1)]) assert.deepEqual([...draped(skin, lost, PLAN)(at)], [...skin(at)]);
});

void test('how far a point is off her is measured to the nearest spot of what she wears', (): void => {
  const faces: readonly WornFace[] = [[corner('left', 0, 0), corner('left', 0.03, 0), corner('spine', 0, 0.03)]];
  for (const lift of [0, 0.004, 0.02]) {
    const spot = wornNear(faces)(new Vector3(0.01, 1 + lift, 0.01));
    assert.ok(Math.abs(spot.far - lift) < 1e-9, `${spot.far}`);
    assert.deepEqual([...spot.shares], [...wornShares(faces)(new Vector3(0.01, 1 + lift, 0.01))]);
  }
  assert.ok(Math.abs(wornNear(faces)(new Vector3(-0.012, 1, 0.01)).far - 0.012) < 1e-9);
});

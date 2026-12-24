import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { evened, type Shares } from './mage-worn-parts.ts';

const HALF: number = 0.03;

function split(at: Vector3): Shares {
  return new Map<string, number>(at.x > 0 || Object.is(at.x, 0) ? [['left', 0.9], ['spine', 0.1]] : [['right', 0.9], ['spine', 0.1]]);
}

function shareOf(x: number, joint: string): number {
  return evened(split, HALF)(new Vector3(x, 1.1, 0.13)).get(joint) ?? 0;
}

void test('two halves of a seam down the middle are held alike, so it cannot open', (): void => {
  for (const [one, other] of [[0, -0], [1e-7, -1e-7]] as const) for (const joint of ['left', 'right', 'spine']) assert.ok(Math.abs(shareOf(one, joint) - shareOf(other, joint)) < 1e-4, `${joint} at ${one}`);
  assert.ok(Math.abs(shareOf(0, 'left') - 0.45) < 1e-9 && Math.abs(shareOf(0, 'right') - 0.45) < 1e-9);
});

void test('away from the middle each side keeps its own hold, and nothing jumps on the way', (): void => {
  assert.equal(shareOf(HALF, 'left'), 0.9);
  assert.equal(shareOf(-HALF, 'right'), 0.9);
  assert.equal(shareOf(HALF, 'right'), 0);
  for (let step: number = -40; step < 40; step += 1) assert.ok(Math.abs(shareOf((step + 1) / 1000, 'left') - shareOf(step / 1000, 'left')) < 0.03, `at ${step} mm`);
});

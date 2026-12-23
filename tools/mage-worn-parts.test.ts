import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { strongest, wornShares, type WornPoint } from './mage-worn-parts.ts';

function heldBy(joint: string, x: number): WornPoint {
  return { at: new Vector3(x, 1, 0), shares: new Map<string, number>([[joint, 1]]) };
}

void test('a vertex keeps its four strongest joints and they sum to one', (): void => {
  const kept = strongest(new Map<string, number>([['a', 0.4], ['b', 0.05], ['c', 0.25], ['d', 0.2], ['e', 0.1]]));
  assert.deepEqual(kept.map(([joint]: readonly [string, number]): string => joint), ['a', 'c', 'd', 'e']);
  assert.ok(Math.abs(kept.reduce((sum: number, [, share]: readonly [string, number]): number => sum + share, 0) - 1) < 1e-9);
  assert.throws((): unknown => strongest(new Map<string, number>()));
});

void test('a new point is held like the worn points around it, and nothing is held out in the open', (): void => {
  const held = wornShares([heldBy('thigh', 0), heldBy('thigh', 0.01), heldBy('shin', 0.02), heldBy('shin', 0.03)]);
  const middle = held(new Vector3(0.015, 1, 0));
  assert.ok(Math.abs((middle.get('thigh') ?? 0) - 0.5) < 1e-6);
  assert.ok(Math.abs((middle.get('shin') ?? 0) - 0.5) < 1e-6);
  assert.ok((held(new Vector3(0, 1, 0)).get('thigh') ?? 0) > 0.95);
  assert.throws((): unknown => held(new Vector3(5, 5, 5)));
});

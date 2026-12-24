import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { blended, strongest, wornShares, type Shares, type WornFace, type WornPoint } from './mage-worn-parts.ts';

const STRIP = { width: 0.06, apart: 0.01 } as const;

function heldBy(joint: string, x: number, z: number): WornPoint {
  return { at: new Vector3(x, 1, z), shares: new Map<string, number>([[joint, 1]]) };
}

function strip(columns: readonly string[]): readonly WornFace[] {
  return columns.slice(1).flatMap((joint: string, index: number): readonly WornFace[] => {
    const [left, right]: readonly [number, number] = [index * STRIP.apart, (index + 1) * STRIP.apart];
    const before: string = columns[index] ?? joint;
    const near: WornPoint = heldBy(before, left, 0);
    const far: WornPoint = heldBy(joint, right, STRIP.width);
    return [[near, heldBy(joint, right, 0), far], [near, far, heldBy(before, left, STRIP.width)]];
  });
}

void test('a vertex keeps its four strongest joints and they sum to one', (): void => {
  const kept = strongest(new Map<string, number>([['a', 0.4], ['b', 0.05], ['c', 0.25], ['d', 0.2], ['e', 0.1]]));
  assert.deepEqual(kept.map(([joint]: readonly [string, number]): string => joint), ['a', 'c', 'd', 'e']);
  assert.ok(Math.abs(kept.reduce((sum: number, [, share]: readonly [string, number]): number => sum + share, 0) - 1) < 1e-9);
  assert.throws((): unknown => strongest(new Map<string, number>()));
});

void test('two holds blend joint by joint, and the ends are the holds themselves', (): void => {
  const [from, to]: readonly [Shares, Shares] = [new Map<string, number>([['shin', 0.75], ['knee', 0.25]]), new Map<string, number>([['thigh', 0.5], ['knee', 0.5]])];
  assert.deepEqual([...blended(from, to, 0)], [...from]);
  assert.deepEqual([...blended(from, to, 1)], [...to]);
  const middle: Shares = blended(from, to, 0.4);
  assert.ok(Math.abs((middle.get('knee') ?? 0) - 0.35) < 1e-9);
  assert.ok(Math.abs([...middle.values()].reduce((sum: number, share: number): number => sum + share, 0) - 1) < 1e-9);
});

void test('a new point is held like the spot of the worn surface right under it, and nothing is held out in the open', (): void => {
  const held = wornShares(strip(['thigh', 'thigh', 'shin', 'shin']));
  for (const lift of [0, 0.002, 0.01]) {
    const middle = held(new Vector3(0.015, 1 + lift, 0.03));
    assert.ok(Math.abs((middle.get('thigh') ?? 0) - 0.5) < 1e-6, `${lift}`);
    assert.ok(Math.abs((middle.get('shin') ?? 0) - 0.5) < 1e-6, `${lift}`);
    assert.ok(Math.abs((held(new Vector3(0.005, 1 + lift, 0.03)).get('thigh') ?? 0) - 1) < 1e-6, `${lift}`);
    assert.ok(Math.abs((held(new Vector3(0.0125, 1 + lift, 0.03)).get('shin') ?? 0) - 0.25) < 1e-6, `${lift}`);
  }
  assert.throws((): unknown => held(new Vector3(5, 5, 5)));
});

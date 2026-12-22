import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CasterArrays } from './shadow-caster.ts';
import { weldCaster } from './shadow-caster.ts';

function arrays(x: readonly number[], joints: readonly number[], weights: readonly number[]): CasterArrays {
  return {
    positions: Float32Array.from(x.flatMap((value: number): number[] => [value, 0, 0])),
    joints: Uint16Array.from(joints.flatMap((joint: number): number[] => [joint, 0, 0, 0])),
    weights: Float32Array.from(weights.flatMap((weight: number): number[] => [weight, 0, 0, 0])),
    indices: Uint32Array.from(x, (_value: number, at: number): number => at),
  };
}

void test('vertices are joined only when place, joint and weight all agree, and the first of each stays in its order', (): void => {
  const welded: CasterArrays = weldCaster(arrays([5, 1, 5, 5, 5, 1], [0, 0, 0, 2, 0, 0], [1, 1, 1, 1, 0.5, 1]));
  assert.deepEqual([...welded.indices], [0, 1, 0, 2, 3, 1]);
  assert.deepEqual([...welded.positions].filter((_value: number, at: number): boolean => at % 3 === 0), [5, 1, 5, 5]);
});

void test('zero and minus zero are one place', (): void => {
  assert.deepEqual([...weldCaster(arrays([0, -0], [0, 0], [1, 1])).indices], [0, 0]);
});

void test('many vertices are joined the same way a plain lookup would join them', (): void => {
  const x: number[] = Array.from({ length: 20_000 }, (_value: unknown, at: number): number => (at * 7919) % 6000);
  const first: Map<number, number> = new Map<number, number>();
  const wanted: number[] = x.map((value: number): number => {
    const found: number = first.get(value) ?? first.size;
    first.set(value, found);
    return found;
  });
  assert.deepEqual([...weldCaster(arrays(x, x.map((): number => 0), x.map((): number => 1))).indices], wanted);
});

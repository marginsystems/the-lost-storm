import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Grid, Noise } from './storm-clouds.ts';
import { latticeNoise, puffed, sampled } from './storm-clouds.ts';

const SIDE: number = 8;
const NEAR: number = 1e-6;

function grid(value: (column: number, row: number) => number): Grid {
  const values: Float32Array = Float32Array.from({ length: SIDE * SIDE * 2 }, (_: unknown, index: number): number => value(index % SIDE, Math.floor(index / SIDE) % SIDE));
  return { columns: SIDE, rows: SIDE, slices: 2, values };
}

void test('an even cloud stays even between the points of its grid', (): void => {
  const even: Grid = grid((): number => 0.5);
  for (const at of [1, 1.25, 2.5, 3.99, 6]) assert.ok(Math.abs(sampled(even, at, at, 0.5) - 0.5) < NEAR);
});

void test('a steady slope is read as a straight line', (): void => {
  const slope: Grid = grid((column: number): number => column);
  for (const at of [1.5, 2.2, 3.5, 4.8]) assert.ok(Math.abs(sampled(slope, at, 3, 0) - at) < NEAR);
});

void test('a bend in the cloud is rounded, so no line of the grid shows in the picture', (): void => {
  const bend: Grid = grid((column: number): number => Math.abs(column - 4));
  const step: number = 0.01;
  const lean = (at: number): number => (sampled(bend, at + step, 3, 0) - sampled(bend, at, 3, 0)) / step;
  let steepest: number = 0;
  for (let at: number = 2; at < 6; at += step) steepest = Math.max(steepest, Math.abs(lean(at + step) - lean(at)));
  assert.ok(steepest < 0.05, String(steepest));
});

void test('billows stay between empty air and a full cloud', (): void => {
  const noise: Noise = latticeNoise(3);
  for (let at: number = 0; at < 200; at += 1) {
    const cloud: number = puffed(noise, at * 0.37, at * 0.21, at * 0.13, { octaves: 6, gain: 0.5 });
    assert.ok(cloud >= 0 && cloud <= 1, String(cloud));
  }
});

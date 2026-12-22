import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LavaField, LavaSample } from './lava-field.ts';
import { bakeLavaField, joined, LAVA_FIELD, sampleLava, veinDepth } from './lava-field.ts';

const SIZE = 192;
const STEP = 0.3;
const field: LavaField = bakeLavaField(SIZE);

function samples(): { readonly x: number; readonly z: number; readonly sample: LavaSample }[] {
  const found: { readonly x: number; readonly z: number; readonly sample: LavaSample }[] = [];
  for (let x: number = 200; x < 224; x += STEP) for (let z: number = 40; z < 64; z += STEP) found.push({ x, z, sample: sampleLava(field, x, z) });
  return found;
}

const all = samples();

void test('the same field is baked every time', (): void => {
  assert.deepEqual(bakeLavaField(32).values, bakeLavaField(32).values);
});

void test('veins take a part of the crust and leave most of it as rock', (): void => {
  const open: number = all.filter(({ sample }): boolean => sample.inside + sample.level > 0).length / all.length;
  assert.ok(open > 0.08 && open < 0.4, `open share ${open}`);
});

void test('a channel widens into pools and pinches into necks', (): void => {
  const deep: number[] = all.map(({ sample }): number => sample.inside).filter((inside: number): boolean => inside > 0);
  assert.ok(Math.max(...deep) > 0.5, `widest ${Math.max(...deep)}`);
  assert.ok(deep.filter((inside: number): boolean => inside < 0.12).length > deep.length * 0.1);
});

void test('the liquid runs along its channel, not across it', (): void => {
  let along: number = 0;
  let across: number = 0;
  for (const { x, z, sample } of all) {
    if (sample.inside < 0 || sample.inside > 0.2) continue;
    const slopeX: number = sampleLava(field, x + 0.15, z).inside - sampleLava(field, x - 0.15, z).inside;
    const slopeZ: number = sampleLava(field, x, z + 0.15).inside - sampleLava(field, x, z - 0.15).inside;
    const length: number = Math.max(Math.hypot(slopeX, slopeZ), 1e-6);
    across += Math.abs(sample.flowX * slopeX + sample.flowZ * slopeZ) / length;
    along += Math.abs(sample.flowX * slopeZ - sample.flowZ * slopeX) / length;
  }
  assert.ok(along > across * 1.6, `along ${along} across ${across}`);
});

void test('the field repeats without a seam', (): void => {
  const cos: number = Math.cos(LAVA_FIELD.turn) * LAVA_FIELD.metres;
  const sin: number = Math.sin(LAVA_FIELD.turn) * LAVA_FIELD.metres;
  for (const [x, z] of [[3, 7], [11.2, 0.4], [19, 21]] as const) {
    assert.ok(Math.abs(sampleLava(field, x, z).inside - sampleLava(field, x + cos, z - sin).inside) < 1e-4);
  }
});

void test('veins close where the crust thins out', (): void => {
  const { x, z } = all.find(({ sample }): boolean => sample.inside + sample.level > 0.1) ?? { x: 0, z: 0 };
  assert.ok(veinDepth(field, x, z, 1) > 0);
  assert.ok(veinDepth(field, x, z, 0) < veinDepth(field, x, z, 1) - 0.5);
});

void test('two channels that meet open into one', (): void => {
  assert.ok(joined(0.1, 0.1, 0.3) > 0.1);
  assert.equal(joined(1, 0, 0.3), 1);
});

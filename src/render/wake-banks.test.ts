import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WAKE_ARCH } from '../opening/wake-reveal.ts';
import { MIST_FRAGMENT } from './void-shaders.ts';
import { WAKE_BANKS, WAKE_BANKS_LIT, WAKE_BANKS_SHAPE } from './wake-banks.ts';

void test('the lit banks of mist are shaped only while a new player wakes, so every other visit pays nothing for them', (): void => {
  assert.match(WAKE_BANKS_LIT.trim(), /^if \(uWakeAir > 0\.0\) \{[^]*\}$/);
  assert.equal(MIST_FRAGMENT.split(WAKE_BANKS_LIT).length, 2);
  const outside: string = MIST_FRAGMENT.replace(WAKE_BANKS_LIT, '').replace(WAKE_BANKS_SHAPE, '');
  assert.ok(!outside.includes('bankBillow'));
});

function reads(source: string, name: string): number {
  return source.split(`${name}(`).length - 1;
}

void test('the banks read the noise six times and take their fine wisps from the mist around them', (): void => {
  const billow: string = WAKE_BANKS_SHAPE.slice(WAKE_BANKS_SHAPE.indexOf('float bankBillow('), WAKE_BANKS_SHAPE.indexOf('float bankFine('));
  const fine: string = WAKE_BANKS_SHAPE.slice(WAKE_BANKS_SHAPE.indexOf('float bankFine('));
  const total: number = reads(WAKE_BANKS_LIT, 'voidPair') + reads(WAKE_BANKS_LIT, 'bankBillow') * reads(billow, 'voidNoise') + reads(WAKE_BANKS_LIT, 'bankFine') * reads(fine, 'voidNoise');
  assert.equal(total, 6);
  assert.equal(reads(WAKE_BANKS_LIT, 'voidFbm'), 0);
  assert.match(WAKE_BANKS_LIT, /float bankWisp = fray - /);
});

void test('the banks are lit from the side the arch stands on', (): void => {
  const { x, z } = WAKE_BANKS.arch;
  assert.ok(Math.abs(Math.hypot(x, z) - 1) < 1e-9);
  assert.ok(x * WAKE_ARCH.offsetX + z * WAKE_ARCH.offsetZ > 0);
});

void test('every number of the banks reaches the shader, and every blend runs from its low edge to its high one', (): void => {
  assert.doesNotMatch(`${WAKE_BANKS_SHAPE}${WAKE_BANKS_LIT}`, /\$|undefined|NaN/);
  for (const [blend, low, high] of WAKE_BANKS_LIT.matchAll(/smoothstep\((-?[\d.]+), (-?[\d.]+),/g)) assert.ok(Number(low) < Number(high), blend);
});

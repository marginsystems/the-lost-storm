import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AUTO_DISPLAY, displayRatio, readDisplay, supportedSamples } from './display.ts';

void test('manual scales bypass automatic reductions, including at fractional density', (): void => {
  assert.equal(displayRatio('native', 1, 2.25), 2.25);
  assert.equal(displayRatio('2', 1, 1), 2);
  assert.equal(displayRatio('auto', 1.25, 2), 1.25);
});

void test('the sample count is supported by the render targets', (): void => {
  assert.equal(supportedSamples('off', 4, [4]), 0);
  assert.equal(supportedSamples('2', 4, [4, 2]), 2);
  assert.equal(supportedSamples('2', 4, [4]), 4);
  assert.equal(supportedSamples('4', 4, [2]), 2);
  assert.equal(supportedSamples('auto', 0, [4]), 0);
  assert.equal(supportedSamples('auto', 4, []), 0);
});

void test('invalid display fields fall back independently', (): void => {
  assert.equal(readDisplay(null), undefined);
  assert.deepEqual(readDisplay({ filter: 'taa', samples: 8, resolution: 'bogus' }), { ...AUTO_DISPLAY, filter: 'taa' });
});

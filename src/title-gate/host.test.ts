import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GATE_HOST, gatePixels } from './host.ts';
import { readBeat } from './orders.ts';

void test('the live gate is drawn at the screen sharpness, up to twice, within its pixel budget', (): void => {
  assert.deepEqual(gatePixels(1720, 967, 1), { width: 1720, height: 967 });
  assert.deepEqual(gatePixels(1720, 967, 2), { width: 3440, height: 1934 });
  assert.deepEqual(gatePixels(390, 844, 3), { width: 780, height: 1688 });
  const large = gatePixels(3840, 2160, 2);
  assert.ok(large.width * large.height <= GATE_HOST.mostPixels * 1.001);
  assert.deepEqual(gatePixels(0, 0, 1), { width: 1, height: 1 });
});

void test('only a known beat is heard from the worker', (): void => {
  assert.equal(readBeat('passed'), 'passed');
  assert.equal(readBeat('anything'), null);
  assert.equal(readBeat({ kind: 'passed' }), null);
});

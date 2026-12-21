import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDuckHold, VOICE_BUS } from './voice-bus.ts';
import type { DuckHold, RoomTap } from './voice-bus.ts';

void test('voice bus room taps stay brief, gentle and balanced across stereo', (): void => {
  const taps: readonly RoomTap[] = VOICE_BUS.taps;
  assert.ok(taps.length >= 2);
  let totalWet: number = 0;
  for (const tap of taps) {
    assert.ok(tap.delay > 0.01 && tap.delay < 0.08);
    assert.ok(tap.gain > 0 && tap.gain < 0.12);
    assert.ok(tap.pan >= -1 && tap.pan <= 1);
    totalWet += tap.gain;
  }
  assert.ok(totalWet < 0.25);
  const highPassHz: number = VOICE_BUS.highPassHz;
  const ratio: number = VOICE_BUS.compressorRatio;
  assert.ok(highPassHz >= 60 && highPassHz <= 120);
  assert.ok(ratio >= 1.5 && ratio <= 4);
});

void test('duck hold stays ducked across the brief gap between consecutive voice lines and releases cleanly after', (): void => {
  const hold: DuckHold = createDuckHold(0.5);
  assert.equal(hold.ducked, false);
  assert.equal(hold.change(1), true);
  assert.equal(hold.ducked, true);

  assert.equal(hold.change(-1), false);
  assert.equal(hold.ducked, true);
  assert.equal(hold.step(0.25), false);
  assert.equal(hold.ducked, true);

  assert.equal(hold.change(1), false);
  assert.equal(hold.ducked, true);
  assert.equal(hold.step(1.0), false);
  assert.equal(hold.ducked, true);

  assert.equal(hold.change(-1), false);
  assert.equal(hold.step(0.3), false);
  assert.equal(hold.ducked, true);
  assert.equal(hold.step(0.25), true);
  assert.equal(hold.ducked, false);
});

void test('releaseNow clears trailing duck hold immediately without dropping still-active speakers', (): void => {
  const hold: DuckHold = createDuckHold(0.5);
  hold.change(1);
  assert.equal(hold.ducked, true);
  assert.equal(hold.releaseNow(), false);
  assert.equal(hold.ducked, true);

  hold.change(-1);
  assert.equal(hold.ducked, true);
  assert.equal(hold.releaseNow(), true);
  assert.equal(hold.ducked, false);
  assert.equal(hold.releaseNow(), false);

  hold.change(1);
  assert.equal(hold.ducked, true);
  assert.equal(hold.step(1.0), false);
  assert.equal(hold.ducked, true);
});

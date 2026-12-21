import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAMERA_ACCENT, sampleAccent, stepAccent, STILL_ACCENT_POSE, stillAccent, triggerHitAccent, triggerLevelAccent } from './camera-accent.ts';

void test('heavy hit accent stays within 1.2% pullback and 0.10 world units and never stacks on repeated hits', (): void => {
  let state = triggerHitAccent(stillAccent(), 1, 3, 4);
  state = stepAccent(state, CAMERA_ACCENT.hitRise);
  const peak = sampleAccent(state);
  assert.ok(Math.abs(peak.zoomScale - (1 + CAMERA_ACCENT.hitPullback)) < 1e-9);
  assert.ok(Math.abs(Math.hypot(peak.shiftX, peak.shiftZ) - CAMERA_ACCENT.hitShift) < 1e-9);

  for (let step: number = 0; step < 20; step += 1) {
    state = triggerHitAccent(state, 5, 1, 0);
    const sampled = sampleAccent(state);
    assert.ok(sampled.zoomScale <= 1 + CAMERA_ACCENT.hitPullback + 1e-9);
    assert.ok(Math.hypot(sampled.shiftX, sampled.shiftZ) <= CAMERA_ACCENT.hitShift + 1e-9);
    state = stepAccent(state, 0.02);
  }
  state = stepAccent(state, CAMERA_ACCENT.hitTotal);
  assert.deepEqual(sampleAccent(state), STILL_ACCENT_POSE);
});

void test('level-up accent pushes in by 3.2% with 0.15 lift and returns to neutral after 1.35s', (): void => {
  let state = triggerLevelAccent(stillAccent());
  state = stepAccent(state, CAMERA_ACCENT.levelRise);
  const peak = sampleAccent(state);
  assert.ok(Math.abs(peak.zoomScale - (1 - CAMERA_ACCENT.levelPushIn)) < 1e-9);
  assert.ok(Math.abs(peak.liftY - CAMERA_ACCENT.levelLift) < 1e-9);
  state = stepAccent(state, CAMERA_ACCENT.levelTotal - CAMERA_ACCENT.levelRise);
  assert.deepEqual(sampleAccent(state), STILL_ACCENT_POSE);
});

void test('a stronger hit arriving mid-fall blends smoothly toward the new direction with zero single-frame jump', (): void => {
  let state = triggerHitAccent(stillAccent(), 0.4, 1, 0);
  state = stepAccent(state, 0.3);
  const before = sampleAccent(state);
  const upgraded = triggerHitAccent(state, 1, 0, 1);
  const after = sampleAccent(upgraded);
  assert.ok(Math.abs(after.zoomScale - before.zoomScale) < 1e-9);
  assert.ok(Math.abs(after.shiftX - before.shiftX) < 1e-9);
  assert.ok(Math.abs(after.shiftZ - before.shiftZ) < 1e-9);
  const rising = sampleAccent(stepAccent(upgraded, CAMERA_ACCENT.hitRise * 0.5));
  assert.ok(rising.zoomScale > after.zoomScale);
  assert.ok(rising.shiftZ > after.shiftZ);
  assert.ok(Math.hypot(rising.shiftX, rising.shiftZ) <= CAMERA_ACCENT.hitShift + 1e-9);
  const peak = sampleAccent(stepAccent(upgraded, CAMERA_ACCENT.hitRise));
  assert.ok(Math.abs(peak.shiftX) < 1e-9);
  assert.ok(Math.abs(peak.shiftZ - CAMERA_ACCENT.hitShift) < 1e-9);
  assert.ok(Math.abs(peak.zoomScale - (1 + CAMERA_ACCENT.hitPullback)) < 1e-9);
});

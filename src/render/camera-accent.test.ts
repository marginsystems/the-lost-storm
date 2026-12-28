import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAMERA_ACCENT, sampleAccent, stepAccent, STILL_ACCENT_POSE, stillAccent, triggerHitAccent, triggerLevelAccent } from './camera-accent.ts';

void test('the hardest hit moves the camera at most 1.2% back and 0.22 units along, and repeated hits never stack', (): void => {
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

void test('the first and last frames of recoil ease in and out of the punch at display cadence', (): void => {
  const struck = triggerHitAccent(stillAccent(), 1, 1, 0);
  for (const hz of [60, 120]) {
    let offset: number = 0;
    let velocity: number = 0;
    for (let frame = 1; frame <= hz * CAMERA_ACCENT.hitTotal; frame++) {
      const shift: number = sampleAccent(stepAccent(struck, frame / hz)).shiftX;
      const step: number = (shift - offset) / CAMERA_ACCENT.hitShift;
      assert.ok(Math.abs(step - velocity) < 0.31 * 60 / hz);
      velocity = step;
      offset = shift;
    }
  }
});

void test('a kick is at its peak within three frames and mostly gone in a fifth of a second', (): void => {
  const struck = triggerHitAccent(stillAccent(), 1, 1, 0);
  assert.ok(sampleAccent(stepAccent(struck, 3 / 60)).shiftX > CAMERA_ACCENT.hitShift * 0.99);
  assert.ok(sampleAccent(stepAccent(struck, 0.2)).shiftX < CAMERA_ACCENT.hitShift * 0.4);
});

void test('every swing of a chain kicks again, and hits inside one swing do not', (): void => {
  const struck = triggerHitAccent(stillAccent(), 0.3, 1, 0);
  const sameSwing = stepAccent(struck, 0.02);
  assert.equal(triggerHitAccent(sameSwing, 0.3, 1, 0), sameSwing);
  const nextSwing = stepAccent(struck, 0.35);
  const again = triggerHitAccent(nextSwing, 0.3, 1, 0);
  assert.notEqual(again, nextSwing);
  assert.ok(Math.abs(sampleAccent(again).shiftX - sampleAccent(nextSwing).shiftX) < 1e-9);
  assert.ok(sampleAccent(stepAccent(again, CAMERA_ACCENT.hitRise)).shiftX > sampleAccent(nextSwing).shiftX * 3);
});

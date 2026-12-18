import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Group, NumberKeyframeTrack, type AnimationAction } from 'three';
import { hitCompression, impactScale, motionBlend, type MotionBlend } from './motion-blend.ts';

function pose(mixer: AnimationMixer, name: string, start: number, end: number = start): AnimationAction {
  return mixer.clipAction(new AnimationClip(name, 1, [new NumberKeyframeTrack('.position[x]', [0, 1], [start, end])]));
}

function near(value: number, expected: number): void {
  assert.ok(Math.abs(value - expected) < 1e-7, String(value));
}

void test('an interrupt keeps the whole outgoing pose and releases every obsolete action', (): void => {
  const root: Group = new Group();
  const mixer: AnimationMixer = new AnimationMixer(root);
  const stride: AnimationAction = pose(mixer, 'stride', 2).play();
  const cast: AnimationAction = pose(mixer, 'cast', 4);
  const death: AnimationAction = pose(mixer, 'death', 7);
  const mix: MotionBlend = motionBlend(stride);
  mix.enter(cast, 0.1, true);
  cast.reset().play();
  mix.advance(0.05);
  mixer.update(0.05);
  near(root.position.x, 3);
  mix.enter(death, 0.08, true);
  death.reset().play();
  mixer.update(0);
  near(root.position.x, 3);
  mix.advance(0.04);
  mixer.update(0.04);
  near(root.position.x, 5);
  mix.advance(0.04);
  mixer.update(0.04);
  near(root.position.x, 7);
  assert.equal(stride.isScheduled(), false);
  assert.equal(cast.isScheduled(), false);
});

void test('a repeated swing begins at frame zero without snapping back to the first key', (): void => {
  const root: Group = new Group();
  const mixer: AnimationMixer = new AnimationMixer(root);
  const swing: AnimationAction = pose(mixer, 'swing', 0, 1).play();
  const mix: MotionBlend = motionBlend(swing);
  for (let index: number = 0; index < 10; index += 1) {
    mixer.update(0.35);
    const previous: number = root.position.x;
    mix.enter(swing, 0.1, true);
    swing.reset().play();
    mixer.update(0);
    near(root.position.x, previous);
    mix.advance(0.1);
    mixer.update(0.1);
    near(root.position.x, 0.1);
  }
  assert.equal(mixer.stats.actions.total, 2);
});

void test('anticipation builds speed into the same contact sample across uneven frames', (): void => {
  for (const frames of [[1], [0.1, 0.4, 0.5], [0.25, 0.75]]) {
    let left: number = 1;
    let reached: number = 0;
    for (const dt of frames) {
      reached += dt * impactScale(left, 1, dt);
      left -= dt;
      if (left > 0) assert.ok(reached < 1 - left);
    }
    near(reached, 1);
  }
});

void test('hit compression rebounds gently then settles to the original proportions', (): void => {
  assert.ok(hitCompression(0) > 0);
  assert.ok(hitCompression(0.11) < 0);
  assert.equal(hitCompression(0.3), 0);
});

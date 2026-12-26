import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Group, QuaternionKeyframeTrack, type Quaternion } from 'three';
import { motionBlend } from './motion-blend.ts';

void test('restarting a swing inside the previous restart keeps the contributing poses and retires the held poses', (): void => {
  const root: Group = new Group();
  const mixer: AnimationMixer = new AnimationMixer(root);
  const swing = mixer.clipAction(new AnimationClip('swing', 1, [new QuaternionKeyframeTrack('.quaternion', [0, 1], [0, 0, 0, 1, 0, 1, 0, 0])])).play();
  const mix = motionBlend(swing);
  for (const dt of [0.45, 0.042, 0.019, 0.06]) {
    mix.advance(dt);
    mixer.update(dt);
    const before: Quaternion = root.quaternion.clone();
    mix.enter(swing, 0.1, true);
    swing.reset().play();
    mixer.update(0);
    assert.ok(before.angleTo(root.quaternion) < 1e-6);
  }
  for (let repeat: number = 0; repeat < 24; repeat++) {
    mix.advance(0.032);
    mixer.update(0.032);
    mix.enter(swing, 0.1, true);
    swing.reset().play();
  }
  assert.ok(mixer.stats.actions.total <= 5);
  mix.advance(0.1);
  mixer.update(0.1);
  assert.equal(mixer.stats.actions.inUse, 1);
  assert.equal(swing.getEffectiveWeight(), 1);
});

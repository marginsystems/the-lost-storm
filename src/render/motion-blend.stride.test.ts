import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Group } from 'three';
import { motionBlend } from './motion-blend.ts';

void test('short steps share the idle pose continuously and release its weight at cruise', (): void => {
  const mixer: AnimationMixer = new AnimationMixer(new Group());
  const idle = mixer.clipAction(new AnimationClip('idle', 1, [])).play();
  const run = mixer.clipAction(new AnimationClip('run', 1, []));
  const mix = motionBlend(idle);
  mix.enter(run, 0.2, false);
  run.play();
  for (const amount of [0.25, 0.5, 0.8, 1, 0.4]) {
    mix.stride(idle, amount);
    mix.advance(0.1);
    mixer.update(0.1);
    assert.ok(Math.abs(run.getEffectiveWeight() + idle.getEffectiveWeight() - 1) < 1e-6);
    assert.equal(run.getEffectiveWeight(), amount === 0.25 ? 0.125 : amount);
  }
  mix.enter(idle, 0.15, false);
  mix.advance(0.2);
  assert.equal(run.isScheduled(), false);
  assert.equal(idle.getEffectiveWeight(), 1);
});

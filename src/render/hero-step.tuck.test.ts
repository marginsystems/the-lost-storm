import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Bone, Group } from 'three';
import { must } from '../../test/support.ts';
import type { ActorPose } from './actor-pose.ts';
import { createHeroStep, recoverySpan } from './hero-step.ts';

const STILL: ActorPose = { pos: { x: 0, z: 0 }, motion: 'still', gait: 0, busy: false, facing: 0, knockTime: 0, deadTime: 0, held: false, beat: null };

void test('the mage rises through the clamped tuck and frees the wrist before the idle blend', (): void => {
  for (const hz of [30, 60, 120]) {
    const root = new Group();
    const hips = new Bone();
    hips.name = 'DEF-spine';
    root.add(hips);
    const step = must(createHeroStep(root, { hips, chest: [], upperChest: undefined, arms: [], neck: undefined, head: undefined }, 1), 'step');
    const clip = new AnimationClip('mage_dodge_roll', 0.74, []);
    const roll = new AnimationMixer(root).clipAction(clip).play();
    const span = recoverySpan(clip.name, 0.16);
    const rate = Math.max(0.6, clip.duration * 0.15 / span);
    step.start('roll', roll);
    let previous = 1;
    for (let frame = 1; frame / hz < span; frame++) {
      step.restore();
      roll.time = Math.min(clip.duration, clip.duration * 0.85 + rate * frame / hz);
      step.step(STILL, 1 / hz, 0, 0, false, 0, 0, true);
      if (frame === hz / 5) assert.ok(step.shape.brace > 0.5 && step.shape.brace < 1);
      if (frame > hz / 5) assert.ok(step.shape.brace <= previous);
      previous = step.shape.brace;
    }
    assert.equal(previous, 0);
    assert.equal(hips.position.y, 0);
  }
});

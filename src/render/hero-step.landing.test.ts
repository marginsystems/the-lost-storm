import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Bone, Group } from 'three';
import { must } from '../../test/support.ts';
import type { ActorPose } from './actor-pose.ts';
import { createHeroStep } from './hero-step.ts';

const STILL: ActorPose = { pos: { x: 0, z: 0 }, motion: 'still', gait: 0, busy: false, facing: 0, knockTime: 0, deadTime: 0, held: false, beat: null };

void test('the knees load as the roll pushes off the palm, then release with the outgoing pose', (): void => {
  const root = new Group();
  const hips = new Bone();
  hips.name = 'pelvis';
  root.add(hips);
  const step = must(createHeroStep(root, { hips, chest: [], upperChest: undefined, arms: [], neck: undefined, head: undefined }, 1), 'step');
  const roll = new AnimationMixer(root).clipAction(new AnimationClip('Roll', 1, [])).play();
  step.start('roll', roll);
  const bend = (phase: number, weight: number = 1): number => {
    step.restore();
    roll.time = phase;
    roll.setEffectiveWeight(weight);
    step.step(STILL, 1 / 60, 0, 0, false, 0, 0, true);
    return -hips.position.y;
  };
  const catchDepth = bend(0.59);
  const loaded = bend(0.7);
  assert.ok(loaded > catchDepth + 0.06);
  assert.ok(bend(0.82) > 0.07);
  assert.ok(bend(0.95) === 0);
  assert.ok(Math.abs(bend(0.7, 0.5) - loaded / 2) < 1e-6);
  assert.ok(bend(0.7, 0) === 0);
});

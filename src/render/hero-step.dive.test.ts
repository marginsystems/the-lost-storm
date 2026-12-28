import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Bone, Group } from 'three';
import { must } from '../../test/support.ts';
import type { ActorPose } from './actor-pose.ts';
import { createHeroStep } from './hero-step.ts';

const LANDING: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: true, held: false, beat: null, deadTime: 0 };

void test('the diving chest keeps folding after the palm plants and eases into push-off', (): void => {
  const hips = new Bone();
  hips.name = 'pelvis';
  const waist = new Bone();
  const root = new Group().add(hips.add(waist));
  const step = must(createHeroStep(root, { hips, chest: [waist], upperChest: waist, head: undefined, neck: undefined, arms: [] }, 1), 'step');
  const roll = new AnimationMixer(root).clipAction(new AnimationClip('Roll', 1, [])).play();
  const base = waist.quaternion.clone();
  step.start('roll', roll);
  const lean = (phase: number, weight: number = 1): number => {
    step.restore();
    roll.time = phase;
    roll.setEffectiveWeight(weight);
    step.step(LANDING, 1 / 60, 0, 0, false, 0, 0, true);
    return waist.quaternion.angleTo(base);
  };
  assert.equal(lean(0.5), 0);
  const plant: number = lean(0.585);
  assert.equal(step.shape.brace, 1);
  const push: number = lean(0.625);
  assert.ok(plant > push * 0.65 && plant < push * 0.85);
  assert.ok(lean(0.625, 0.5) < plant);
  assert.equal(lean(0.625, 0), 0);
});

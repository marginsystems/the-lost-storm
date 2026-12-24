import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content, SkillTreeNodeDef } from '../content/types.ts';
import { canAllocate } from '../progression.ts';
import { toSave } from '../save.ts';
import type { SaveData } from '../save.ts';
import { createWorld } from '../world/create.ts';
import { openBench } from './scale.ts';
import type { Bench } from './scale.ts';
import { pointPlan, pointSteps } from './spend.ts';
import type { PointPlan } from './spend.ts';

const content: Content = loadContent();

function bench(skillPoints: number): Bench {
  const save: SaveData = toSave(createWorld(content, { seed: 2, save: null }));
  return openBench(content, { ...save, level: 40, allocated: ['storm_storm_bolt', 'stormcallers_focus'], skillPoints });
}

void test('the points are planned one route at a time and the plan is the same as the one made at once', (): void => {
  const steps: Generator<void, PointPlan, void> = pointSteps(bench(8));
  let slices: number = 0;
  let step: IteratorResult<void, PointPlan> = steps.next();
  while (step.done !== true) {
    slices += 1;
    step = steps.next();
  }
  assert.ok(slices > 1);
  assert.deepEqual(step.value, pointPlan(bench(8)));
});

void test('every place in the plan can be taken in the order it is given', (): void => {
  const plan: PointPlan = pointPlan(bench(8));
  const held: string[] = ['storm_storm_bolt', 'stormcallers_focus'];
  assert.ok(plan.places.length > 1);
  for (const node of plan.places.map((place: SkillTreeNodeDef): string => place.id)) {
    assert.ok(canAllocate(content, held, 1, node), node);
    held.push(node);
  }
});

void test('with no points there is one empty plan and nothing to wait for', (): void => {
  const step: IteratorResult<void, PointPlan> = pointSteps(bench(0)).next();
  assert.ok(step.done === true && step.value.places.length === 0);
});

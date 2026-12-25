import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import { CALM, createCalmWatch, createStillWatch, pressed, standingStill } from './calm.ts';
import type { CalmWatch } from './calm.ts';

const content: Content = loadContent();
const STEP = 0.1;

function besideFoe(): { readonly world: World; readonly foe: MonsterState } {
  const world: World = worldIn(content, 'hall_of_time', 1);
  const foe: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.alive), 'a living monster in the hall');
  for (const monster of world.monsters) monster.aggro = false;
  world.player.pos.x = foe.pos.x + 2;
  world.player.pos.z = foe.pos.z;
  return { world, foe };
}

void test('a foe that hunts the hero from close by is a fight, one that sleeps, lies dead or is far away is not', (): void => {
  const { world, foe } = besideFoe();
  assert.equal(pressed(world), false);
  foe.aggro = true;
  assert.equal(pressed(world), true);
  world.player.pos.x = foe.pos.x + CALM.range + 1;
  assert.equal(pressed(world), false);
  world.player.pos.x = foe.pos.x;
  foe.alive = false;
  assert.equal(pressed(world), false);
});

void test('a hero stands still when nothing hunts them, their feet rest and they are awake', (): void => {
  const { world, foe } = besideFoe();
  assert.equal(standingStill(world), true);
  world.player.gait = 1;
  assert.equal(standingStill(world), false);
  world.player.gait = 0;
  foe.aggro = true;
  assert.equal(standingStill(world), false);
  const waking: World = createWorld(content, { seed: 1, save: null });
  assert.equal(waking.wake === null, standingStill(waking));
});

void test('standing still counts from the moment the hero stopped, and not across a time nobody looked', (): void => {
  let at: number = 0;
  let still: boolean = true;
  const stood: (ms: number) => boolean = createStillWatch((): boolean => still, (): number => at);
  const lookAt = (time: number, resting: boolean): boolean => {
    at = time;
    still = resting;
    return stood(300);
  };
  assert.equal(stood(0), true);
  assert.deepEqual([lookAt(100, true), lookAt(200, true), lookAt(300, true)], [false, false, true]);
  assert.deepEqual([lookAt(400, false), lookAt(500, true), lookAt(700, true), lookAt(800, true)], [false, false, false, true]);
  assert.equal(lookAt(800 + CALM.unseenMs + 1, true), false);
});

void test('calm comes back only after the fight has been over for a moment', (): void => {
  const { world, foe } = besideFoe();
  const calm: CalmWatch = createCalmWatch();
  assert.equal(calm.step(world, STEP), true);
  foe.aggro = true;
  assert.equal(calm.step(world, STEP), false);
  foe.alive = false;
  assert.equal(calm.step(world, STEP), false);
  assert.equal(calm.step(world, CALM.restSeconds), true);
});

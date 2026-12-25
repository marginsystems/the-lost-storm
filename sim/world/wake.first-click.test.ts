import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { createWorld } from './create.ts';
import { stepWorld } from './step.ts';
import type { Command, World } from './types.ts';
import { FIRST_STEP } from './wake.ts';

const content: Content = loadContent();
const DT: number = 1 / 60;
const CLICK_AT: number = 1;
const ARRIVES: number = 3;
const SETS_OFF: number = 0.1;

function waking(seed: number): World {
  return createWorld(content, { seed, save: null, opening: true });
}

function wait(world: World, seconds: number): void {
  for (let step: number = 0; step < Math.round(seconds / DT); step += 1) stepWorld(world, [], DT);
}

function clickWhileWaking(world: World, commands: readonly Command[]): Vec2 {
  const from: Vec2 = { ...world.player.pos };
  wait(world, CLICK_AT);
  for (const command of commands) stepWorld(world, [command], DT);
  while (world.wake !== null) {
    stepWorld(world, [], DT);
    assert.equal(distance(world.player.pos, from), 0);
  }
  return from;
}

function toward(world: World, x: number, z: number): Command {
  return { type: 'move', held: false, dest: { x: world.player.pos.x + x, z: world.player.pos.z + z } };
}

void test('a hero clicked while he wakes sets off the moment he stands, to the place that was clicked', (): void => {
  const world: World = waking(3);
  const from: Vec2 = clickWhileWaking(world, [toward(world, 6, 0)]);
  wait(world, SETS_OFF);
  assert.ok(world.player.pos.x > from.x);
  wait(world, ARRIVES);
  assert.ok(distance(world.player.pos, { x: from.x + 6, z: from.z }) < 0.1);
});

void test('one click while he wakes is enough to bring the shore in front of him', (): void => {
  const world: World = waking(4);
  clickWhileWaking(world, [toward(world, 0.5, 0)]);
  wait(world, ARRIVES / 2);
  assert.ok(must(world.shore, 'shore').facing.x > 0.99);
});

void test('a click far off or at his feet still makes a short walk', (): void => {
  const far: World = waking(5);
  const start: Vec2 = clickWhileWaking(far, [toward(far, 0, 60)]);
  wait(far, ARRIVES);
  assert.ok(Math.abs(distance(far.player.pos, start) - FIRST_STEP.most) < 0.1);
  const near: World = waking(6);
  const feet: Vec2 = clickWhileWaking(near, [toward(near, 0, 0)]);
  wait(near, ARRIVES);
  assert.ok(Math.abs(distance(near.player.pos, feet) - FIRST_STEP.least) < 0.1);
});

void test('the last of several clicks counts, and a key let go again counts like a click', (): void => {
  const world: World = waking(7);
  const from: Vec2 = clickWhileWaking(world, [toward(world, 6, 0), { type: 'walk', held: true, dest: { x: world.player.pos.x, z: world.player.pos.z - 2 } }, { type: 'stop' }]);
  wait(world, ARRIVES);
  assert.ok(distance(world.player.pos, { x: from.x, z: from.z - FIRST_STEP.least }) < 0.1);
});

void test('a hero nobody clicks stands where he woke', (): void => {
  const world: World = waking(8);
  const from: Vec2 = clickWhileWaking(world, []);
  wait(world, 1);
  assert.deepEqual(world.player.pos, from);
});

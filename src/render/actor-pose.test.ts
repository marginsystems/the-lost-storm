import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stepWorld } from '../../sim/world/step.ts';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import { poseOf } from './actor-pose.ts';

const STEP: number = 1 / 60;

void test('a push that lands as a swing starts never takes the swing away from the hero', (): void => {
  const world = shapeArena(['cleave']);
  const { player } = world;
  player.facing = Math.PI / 2;
  player.knock.x = -6;
  stepWorld(world, [{ type: 'skill', slot: 0, aim: offset(1.6, 0), targetId: null }], STEP);
  assert.ok(player.action !== null);
  assert.equal(player.motion, 'knocked');
  const pose = poseOf(player, null);
  assert.equal(pose.motion, 'still');
  assert.equal(pose.knockTime, 0);
  assert.equal(pose.busy, true);
});

void test('a pushed hero with nothing in hand still reels', (): void => {
  const world = shapeArena([]);
  world.player.knock.x = -6;
  stepWorld(world, [], STEP);
  const pose = poseOf(world.player, null);
  assert.equal(pose.motion, 'knocked');
  assert.ok(pose.knockTime > 0);
});

void test('a pushed monster still reels in the middle of its swing', (): void => {
  const world = shapeArena([]);
  const monster = dummy(world, offset(2, 0));
  monster.knock.x = 6;
  stepWorld(world, [], STEP);
  assert.equal(poseOf(monster, null).motion, 'knocked');
});

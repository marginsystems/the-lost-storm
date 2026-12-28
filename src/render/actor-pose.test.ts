import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stepWorld } from '../../sim/world/step.ts';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import { DEGREES_TO_RADIANS, directionOf, type ReadonlyVec2 } from '../../sim/math.ts';
import { poseOf, sweepBearing } from './actor-pose.ts';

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
  assert.equal(pose.recoilBearing, undefined);
  assert.equal(pose.busy, true);
  assert.equal(pose.arcHalf, 135 * DEGREES_TO_RADIANS / 2);
});

void test('a boss releases a sidestep at the painted edge even while its feet finish turning', (): void => {
  const world = shapeArena([]);
  const base = poseOf(dummy(world, offset(2, 0)), null);
  for (const degrees of [90, 120, 150]) {
    const arcHalf: number = degrees * DEGREES_TO_RADIANS / 2;
    const facing: number = Math.PI - 0.1;
    const pose = { ...base, pos: { x: 0, z: 0 }, facing, arcHalf };
    const target = (share: number): ReadonlyVec2 => directionOf(facing + arcHalf * share);
    for (const side of [-1, 1]) {
      const half: number = sweepBearing(pose, target(side * 0.5), facing);
      assert.ok(Math.abs(half - side * arcHalf * 0.5) < 1e-8);
      const fade: number = sweepBearing(pose, target(side * 0.95), facing);
      assert.ok(Math.sign(fade) === side && Math.abs(fade) < Math.abs(half));
      assert.equal(sweepBearing(pose, target(side * 1.01), facing + side * 0.4), 0);
    }
    assert.equal(sweepBearing(pose, pose.pos, facing), 0);
    assert.equal(sweepBearing(pose, null, facing), 0);
    assert.equal(sweepBearing(base, target(0.1), facing), 0);
  }
});

void test('a pushed hero with nothing in hand still reels', (): void => {
  const world = shapeArena([]);
  world.player.knock.x = -6;
  stepWorld(world, [], STEP);
  const pose = poseOf(world.player, null);
  assert.equal(pose.motion, 'knocked');
  assert.ok(pose.knockTime > 0);
  assert.equal(pose.recoilBearing, Math.PI / 2);
});

void test('a pushed monster still reels in the middle of its swing', (): void => {
  const world = shapeArena([]);
  const monster = dummy(world, offset(2, 0));
  monster.knock.x = 6;
  stepWorld(world, [], STEP);
  assert.equal(poseOf(monster, null).motion, 'knocked');
  assert.equal(poseOf(monster, null).recoilBearing, undefined);
});

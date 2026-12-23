import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { HeroReturn } from './hero-return.ts';
import { createHeroReturn, HERO_RETURN } from './hero-return.ts';
import type { WakePose } from './wake-pose.ts';

const DT: number = 1 / 60;

function risen(): { readonly hero: PlayerState; readonly back: HeroReturn } {
  const world: World = shapeArena([]);
  const back: HeroReturn = createHeroReturn();
  back.begin();
  return { hero: world.player, back };
}

void test('a hero who never fell stands as usual', (): void => {
  const world: World = shapeArena([]);
  assert.equal(createHeroReturn().poseOf(world.player, DT), null);
});

void test('the hero comes back on one knee with the head bowed and gets up without a jump', (): void => {
  const { hero, back } = risen();
  const poses: WakePose[] = [];
  for (let pose: WakePose | null = back.poseOf(hero, DT); pose !== null; pose = back.poseOf(hero, DT)) poses.push(pose);
  const first: WakePose = must(poses[0], 'first pose');
  assert.equal(first.share, HERO_RETURN.knee);
  assert.ok(first.dip > 0.3);
  for (const [index, pose] of poses.entries()) {
    const before: WakePose = poses[index - 1] ?? pose;
    assert.ok(pose.share >= before.share && pose.share - before.share < 0.03, `frame ${index}`);
  }
  assert.ok(must(poses.at(-1), 'last pose').share > 0.99);
  assert.ok(Math.abs(poses.length * DT - HERO_RETURN.hold - HERO_RETURN.span) < 0.05);
});

void test('a step or a blow by the player ends the rise on that frame and it does not start again', (): void => {
  const walking = risen();
  assert.notEqual(walking.back.poseOf(walking.hero, DT), null);
  walking.hero.moving = true;
  assert.equal(walking.back.poseOf(walking.hero, DT), null);
  walking.hero.moving = false;
  assert.equal(walking.back.poseOf(walking.hero, DT), null);
  const pushed = risen();
  pushed.hero.knock = { x: 6, z: 0 };
  assert.equal(pushed.back.poseOf(pushed.hero, DT), null);
});

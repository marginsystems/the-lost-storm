import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, echoesOf, run, slay, standAt } from '../../test/moment-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { forceStrike, MOMENTS } from './moments.ts';
import type { MomentState, World } from './types.ts';

const CONTENT: Content = loadContent();
const LIMIT: number = 90;

function untilNextStrike(won: boolean, seed: number): number {
  const world: World = worldIn(CONTENT, 'hall_of_time', seed);
  world.monsters = [];
  world.player.invulnerable = 1e9;
  if (won) world.player.flags = { ...world.player.flags, first_moment: 'cleared' };
  standAt(world, { x: 32, z: 30 });
  const moment: MomentState = must(forceStrike(world, { x: 38, z: 30 }, 'first_fire'), 'a strike');
  run(world, CONTENT.moments.telegraph + DT * 2);
  standAt(world, moment.pos);
  run(world, 2);
  world.moments = [moment];
  slay(world, echoesOf(world, moment));
  for (let seconds: number = 0; seconds < LIMIT; seconds += DT) {
    run(world, DT);
    if (world.moments.some((other: MomentState): boolean => other.id !== moment.id)) return seconds;
  }
  return LIMIT;
}

void test('after the first win the storm holds its breath, so the hero can see the way on', (): void => {
  for (let seed: number = 1; seed <= 4; seed += 1) {
    const seconds: number = untilNextStrike(false, seed);
    assert.ok(seconds >= MOMENTS.breather - 1 && seconds < LIMIT, `seed ${seed}: ${seconds} s`);
  }
});

void test('a later win leaves the storm its own pace', (): void => {
  for (let seed: number = 1; seed <= 4; seed += 1) assert.ok(untilNextStrike(true, seed) < MOMENTS.breather / 2, `seed ${seed}`);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, echoesOf, run, slay, standAt } from '../../test/moment-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { MomentDef, WeightedMoment } from '../content/moment-types.ts';
import type { Content } from '../content/types.ts';
import { xpToNextLevel } from '../progression.ts';
import { clearMoments, forceStrike, startMoments } from './moments.ts';
import { stepWorld } from './step.ts';
import { setFlags } from './story.ts';
import type { MomentState, World, WorldEvent } from './types.ts';

const CONTENT: Content = loadContent();
const HALL: string = 'hall_of_time';
const FIRST: MomentDef = must(CONTENT.moments.defs.get('first_fire'), 'the first storm fight');
const STRIKES: number = 400;

function win(world: World, def: string): WorldEvent[] {
  standAt(world, { x: 14, z: 30 });
  const moment: MomentState = must(forceStrike(world, { x: 20, z: 30 }, def), 'strike');
  for (let step: number = 0; step < 300 && moment.phase === 'mark'; step += 1) stepWorld(world, [], DT);
  standAt(world, moment.pos);
  for (let step: number = 0; step < 90 && moment.phase !== 'awake'; step += 1) stepWorld(world, [], DT);
  slay(world, echoesOf(world, moment));
  const events: WorldEvent[] = [];
  for (let step: number = 0; step < 300 && moment.outcome === null; step += 1) events.push(...stepWorld(world, [], DT));
  assert.equal(moment.outcome, 'resolved');
  return events;
}

function strikesAt(level: number): Set<string> {
  const world: World = worldIn(CONTENT, HALL, 7);
  setFlags(world, { first_moment: 'cleared' });
  world.player.level = level;
  const seen: Set<string> = new Set<string>();
  for (let strike: number = 0; strike < STRIKES; strike += 1) {
    seen.add(must(forceStrike(world, { x: 40, z: 47 }, null), 'strike').def.id);
    clearMoments(world);
  }
  return seen;
}

void test('the first storm fight won raises a new hero to level two, with a point for the win and the points of the level', (): void => {
  const world: World = worldIn(CONTENT, HALL, 5);
  assert.equal(world.player.level, 1);
  const events: WorldEvent[] = win(world, FIRST.id);
  assert.equal(world.player.level, FIRST.reward.raisesTo);
  assert.equal(world.player.xp, 0);
  assert.equal(events.filter((event: WorldEvent): boolean => event.type === 'level_up').length, 1);
  assert.equal(world.player.skillPoints, 1 + CONTENT.chart.pointsPerLevel);
});

void test('a hero who is nearly there keeps what the fight itself pays past the level', (): void => {
  const world: World = worldIn(CONTENT, HALL, 5);
  world.player.xp = xpToNextLevel(CONTENT.player.xp, 1) - 1;
  win(world, FIRST.id);
  assert.equal(world.player.level, 2);
  assert.ok(world.player.xp > 0);
});

void test('a hero past the level is paid only for the fight', (): void => {
  const world: World = worldIn(CONTENT, HALL, 5);
  world.player.level = 4;
  win(world, FIRST.id);
  assert.equal(world.player.level, 4);
  assert.ok(world.player.xp > 0 && world.player.xp < xpToNextLevel(CONTENT.player.xp, 1));
});

void test('a win that lifts the hero past what the foes were worth is not called reduced', (): void => {
  const world: World = worldIn(CONTENT, HALL, 5);
  standAt(world, { x: 14, z: 30 });
  const moment: MomentState = must(forceStrike(world, { x: 20, z: 30 }, FIRST.id), 'strike');
  for (let step: number = 0; step < 300 && moment.phase === 'mark'; step += 1) stepWorld(world, [], DT);
  standAt(world, moment.pos);
  for (let step: number = 0; step < 90 && moment.phase !== 'awake'; step += 1) stepWorld(world, [], DT);
  slay(world, echoesOf(world, moment));
  moment.reduced = { side: 'below', share: 0.5 };
  moment.full = moment.bounty * 2;
  const events: WorldEvent[] = [];
  for (let step: number = 0; step < 300 && moment.outcome === null; step += 1) events.push(...stepWorld(world, [], DT));
  assert.equal(world.player.level, 2);
  assert.deepEqual(events.flatMap((event: WorldEvent): unknown[] => (event.type === 'xp' ? [event.reduced] : [])), [null]);
});

void test('the fight that raises a hero never strikes again once it is won', (): void => {
  const world: World = worldIn(CONTENT, HALL, 5);
  win(world, FIRST.id);
  run(world, 3);
  startMoments(world);
  for (let strike: number = 0; strike < STRIKES; strike += 1) {
    assert.notEqual(must(forceStrike(world, { x: 40, z: 47 }, null), 'strike').def.id, FIRST.id);
    clearMoments(world);
  }
});

void test('the Hall strikes only the storm fights the hero is ready for, and new ones join as the hero grows', (): void => {
  const table: readonly WeightedMoment[] = must(CONTENT.zones.get(HALL)?.moments, 'the Hall field').table;
  const always: string[] = table.filter((entry: WeightedMoment): boolean => entry.when === undefined).map((entry: WeightedMoment): string => entry.moment);
  assert.deepEqual([...strikesAt(2)].toSorted(), always.toSorted());
  assert.ok(strikesAt(3).size > strikesAt(2).size);
  assert.deepEqual([...strikesAt(7)].toSorted(), table.map((entry: WeightedMoment): string => entry.moment).toSorted());
});

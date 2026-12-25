import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { isWalkable } from '../nav/grid.ts';
import { startQuests } from './quests.ts';
import type { RoadBolts } from './road-bolts.ts';
import { createRoadBolts, ROAD_BOLTS, stepRoadBolts } from './road-bolts.ts';
import { stepWorld } from './step.ts';
import { setFlags } from './story.ts';
import type { World } from './types.ts';

const CONTENT: Content = loadContent();
const DT: number = 0.05;
const PACE: number = 5;
const EXIT: Vec2 = must(must(CONTENT.zones.get('hall_of_time'), 'the Hall').exits.find((exit): boolean => exit.to === 'hideout'), 'the way on');

interface Bolt {
  readonly after: number;
  readonly at: Vec2;
}

function hall(won: boolean, at: Vec2 = { x: 32, z: 30 }): World {
  const world: World = worldIn(CONTENT, 'hall_of_time', 1);
  world.monsters = [];
  world.moments = [];
  world.player.quests = { out_of_the_mist: 1, the_first_taker: won ? 1 : 0 };
  startQuests(world);
  if (won) setFlags(world, { first_moment: 'cleared' });
  for (let tick: number = 0; tick < 3; tick += 1) stepWorld(world, [], DT);
  world.dialogue = null;
  world.player.pos = { ...at };
  return world;
}

function watch(world: World, seconds: number, walk: (last: Vec2 | null) => void = (): void => undefined, state: RoadBolts = createRoadBolts()): Bolt[] {
  const bolts: Bolt[] = [];
  for (let after: number = 0; after < seconds; after += DT) {
    walk(bolts.at(-1)?.at ?? null);
    const at: Vec2 | null = stepRoadBolts(state, world, DT);
    if (at !== null) bolts.push({ after, at });
  }
  return bolts;
}

function toward(world: World, goal: Vec2): void {
  const far: number = distance(world.player.pos, goal);
  const share: number = Math.min(1, (PACE * DT) / Math.max(far, DT));
  world.player.pos = { x: world.player.pos.x + (goal.x - world.player.pos.x) * share, z: world.player.pos.z + (goal.z - world.player.pos.z) * share };
}

void test('soon after the first win lightning strikes the road ahead, on the way to the exit', (): void => {
  const world: World = hall(true);
  const from: Vec2 = { ...world.player.pos };
  const first: Bolt = must(watch(world, 6)[0], 'a bolt');
  assert.ok(first.after >= ROAD_BOLTS.first && first.after < ROAD_BOLTS.first + 1, `first bolt after ${first.after} s`);
  assert.ok(isWalkable(world.grid, first.at.x, first.at.z));
  assert.ok(distance(first.at, from) <= ROAD_BOLTS.ahead + 1e-6 && distance(first.at, from) > ROAD_BOLTS.close);
  assert.ok(distance(first.at, EXIT) < distance(from, EXIT) - ROAD_BOLTS.close);
});

void test('nothing strikes the road before the first win, and nothing strikes it in the Hideout', (): void => {
  assert.deepEqual(watch(hall(false), 20), []);
  const town: World = worldIn(CONTENT, 'hideout', 1);
  assert.deepEqual(watch(town, 20), []);
});

void test('a hero who stands still sees the same spot struck again, less often as time goes, and not for ever', (): void => {
  const bolts: Bolt[] = watch(hall(true), 200);
  assert.equal(bolts.length, ROAD_BOLTS.enough);
  const spot: Vec2 = must(bolts[0], 'a bolt').at;
  assert.ok(bolts.every((bolt: Bolt): boolean => distance(bolt.at, spot) === 0));
  const gaps: number[] = bolts.slice(1).map((bolt: Bolt, index: number): number => bolt.after - must(bolts[index], 'the one before').after);
  assert.ok(must(gaps[0], 'a gap') < must(gaps.at(-1), 'the last gap'));
});

void test('a hero who follows the bolts is led to the way on, and the last one falls short of it', (): void => {
  const world: World = hall(true);
  const bolts: Bolt[] = watch(world, 60, (last: Vec2 | null): void => {
    if (last !== null) toward(world, last);
  });
  const spots: Vec2[] = bolts.map((bolt: Bolt): Vec2 => bolt.at).filter((at: Vec2, index: number, all: readonly Vec2[]): boolean => index === 0 || distance(at, all[index - 1] ?? at) > 0);
  assert.ok(spots.length >= 4, `${spots.length} spots`);
  for (let index: number = 1; index < spots.length; index += 1) assert.ok(distance(must(spots[index], 'a spot'), EXIT) < distance(must(spots[index - 1], 'a spot'), EXIT));
  assert.ok(distance(world.player.pos, EXIT) < 2 * ROAD_BOLTS.arrives);
  assert.ok(spots.every((at: Vec2): boolean => distance(at, EXIT) >= ROAD_BOLTS.arrives));
  for (let index: number = 1; index < bolts.length; index += 1) assert.ok(must(bolts[index], 'a bolt').after - must(bolts[index - 1], 'a bolt').after >= ROAD_BOLTS.onward - DT);
});

void test('a hero who walks the other way is shown the way from where he is', (): void => {
  const world: World = hall(true, { x: 40, z: 30 });
  const bolts: Bolt[] = watch(world, 14, (): void => toward(world, { x: 16, z: 30 }));
  const last: Bolt = must(bolts.at(-1), 'a bolt');
  assert.ok(distance(last.at, world.player.pos) <= ROAD_BOLTS.lost);
  assert.ok(last.at.x > world.player.pos.x);
});

void test('no bolt falls while the hero talks, lies dead or fights', (): void => {
  const dead: World = hall(true);
  dead.player.alive = false;
  assert.deepEqual(watch(dead, 20), []);
  const talking: World = hall(true);
  const npc = must([...CONTENT.npcs.values()][0], 'a person');
  talking.dialogue = { npcId: 1, npc, talk: must(npc.talks[0], 'a talk'), replay: false, index: 0, furthest: 0 };
  assert.deepEqual(watch(talking, 20), []);
  const world: World = hall(true);
  const state: RoadBolts = createRoadBolts();
  const other: World = worldIn(CONTENT, 'hall_of_time', 1);
  const foe = must(other.monsters.find((monster): boolean => monster.alive), 'a monster');
  world.monsters = [{ ...foe, aggro: true, pos: { x: world.player.pos.x + 6, z: world.player.pos.z } }];
  assert.deepEqual(watch(world, 20, undefined, state), []);
  world.monsters = [];
  const next: Bolt = must(watch(world, 6, undefined, state)[0], 'a bolt after the fight');
  assert.ok(next.after >= ROAD_BOLTS.calm - ROAD_BOLTS.look - DT, `${next.after}`);
});

void test('the bolts leave the world as it was', (): void => {
  const world: World = hall(true);
  const seen = (): string => JSON.stringify([world.moments, world.events, world.player.pos, world.strikeTimer, world.nextId, world.rng.state()]);
  const before: string = seen();
  assert.ok(watch(world, 20).length > 2);
  assert.equal(seen(), before);
});

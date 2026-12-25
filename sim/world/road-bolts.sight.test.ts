import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { isWalkable } from '../nav/grid.ts';
import { startQuests } from './quests.ts';
import type { RoadBolts, RoadSight } from './road-bolts.ts';
import { createRoadBolts, roadAhead, ROAD_BOLTS, stepRoadBolts } from './road-bolts.ts';
import { stepWorld } from './step.ts';
import { setFlags } from './story.ts';
import type { World } from './types.ts';

const CONTENT: Content = loadContent();
const HALL: ZoneDef = must(CONTENT.zones.get('hall_of_time'), 'the Hall');
const EXIT: Vec2 = must(HALL.exits.find((exit): boolean => exit.to === 'hideout'), 'the way on');
const START: Vec2 = { x: 32, z: 30 };
const DT: number = 0.05;
const unseen: RoadSight = (): boolean => false;
const within = (reach: number): RoadSight => (spot: Vec2): boolean => distance(spot, START) <= reach;

function hall(): World {
  const world: World = worldIn(CONTENT, 'hall_of_time', 1);
  world.player.pos = { ...START };
  return world;
}

function strikeWithin(reach: number): Vec2 {
  const world: World = hall();
  return must(roadAhead(world, EXIT, (spot: Vec2): boolean => distance(spot, world.player.pos) <= reach), 'a strike');
}

void test('a strike falls as far ahead as the player can see, and never past the longest reach', (): void => {
  const open: number = distance(strikeWithin(100), START);
  assert.ok(open <= ROAD_BOLTS.ahead + 1e-6 && open > ROAD_BOLTS.ahead - 1.5, `${open}`);
  const short: number = distance(strikeWithin(6), START);
  assert.ok(short <= 6 && short > 6 - 2 * ROAD_BOLTS.pace, `${short}`);
});

void test('when the player sees nothing of the road the strike falls at the nearest spot, which is not yet reached', (): void => {
  const spot: Vec2 = strikeWithin(0);
  const near: number = distance(spot, START);
  assert.ok(near > ROAD_BOLTS.close && near <= ROAD_BOLTS.nearest + 1e-6, `${near}`);
  assert.ok(isWalkable(hall().grid, spot.x, spot.z));
});

void test('wherever the hero stands in the Hall and however the road bends, a strike never falls where he already is', (): void => {
  const world: World = hall();
  const { columns, rows, cellSize } = world.grid;
  let struck: number = 0;
  for (let x: number = 1; x < columns * cellSize; x += 1) {
    for (let z: number = 1; z < rows * cellSize; z += 1) {
      if (!isWalkable(world.grid, x, z)) continue;
      world.player.pos = { x, z };
      const spot: Vec2 | null = roadAhead(world, EXIT, unseen);
      if (spot === null) continue;
      struck += 1;
      assert.ok(distance(spot, world.player.pos) > ROAD_BOLTS.close, `${x},${z}: ${distance(spot, world.player.pos)}`);
    }
  }
  assert.ok(struck > 1000, `${struck}`);
});

void test('a small view does not add strikes close to the way out', (): void => {
  const world: World = hall();
  world.player.pos = { x: EXIT.x - ROAD_BOLTS.arrives - ROAD_BOLTS.nearest - 1, z: EXIT.z };
  assert.equal(roadAhead(world, EXIT, (): boolean => true), null);
  assert.equal(roadAhead(world, EXIT, (): boolean => false), null);
});

function strikes(seconds: number, sees: (after: number) => RoadSight): Vec2[] {
  const world: World = hall();
  world.monsters = [];
  world.moments = [];
  world.player.quests = { out_of_the_mist: 1, the_first_taker: 1 };
  startQuests(world);
  setFlags(world, { first_moment: 'cleared' });
  for (let tick: number = 0; tick < 3; tick += 1) stepWorld(world, [], DT);
  world.dialogue = null;
  world.player.pos = { ...START };
  const state: RoadBolts = createRoadBolts();
  const fell: Vec2[] = [];
  for (let after: number = 0; after < seconds; after += DT) {
    const at: Vec2 | null = stepRoadBolts(state, world, DT, sees(after));
    if (at !== null) fell.push(at);
  }
  return fell;
}

void test('when the view shrinks after a strike the next one comes nearer, and it stays there while it is seen', (): void => {
  const fell: Vec2[] = strikes(14, (after: number): RoadSight => within(after < 4 ? 100 : 6));
  assert.ok(fell.length >= 3, `${fell.length}`);
  assert.ok(distance(must(fell[0], 'the first strike'), START) > 6);
  assert.ok(fell.slice(1).every((at: Vec2): boolean => distance(at, START) <= 6));
  assert.ok(fell.slice(2).every((at: Vec2): boolean => distance(at, must(fell[1], 'the second strike')) === 0));
});

void test('a hero who stands still where nothing of the road is seen is not struck at for ever', (): void => {
  assert.equal(strikes(200, (): RoadSight => within(0)).length, ROAD_BOLTS.enough);
});

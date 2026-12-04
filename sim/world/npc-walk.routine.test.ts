import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, withoutGlitches, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { isWalkable, lineWalkable } from '../nav/grid.ts';
import { findPath } from '../nav/path.ts';
import type { WalkRegion } from '../nav/region.ts';
import { inRegion, walkRegion } from '../nav/region.ts';
import type { NpcRoutineState } from './npc-types.ts';
import { stepNpcs } from './npc-walk.ts';
import { stepWorld } from './step.ts';
import type { NpcState, World } from './types.ts';
import { enterZone } from './zones.ts';

const CONTENT: Content = loadContent();
const DT: number = 1 / 30;
const APPROACH_LIMIT: number = 420;

function person(world: World, id: string): NpcState {
  return must(world.npcs.find((entry: NpcState): boolean => entry.def.id === id), id);
}

void test('Hideout routines have walkable stops and navigable routes between them', (): void => {
  const world: World = worldIn(CONTENT, 'hideout', 1);
  const reachable: WalkRegion = walkRegion(world.grid, world.zone.playerStart);
  for (const npc of world.zone.npcs) {
    if (npc.routine === undefined) continue;
    let from: Vec2 = must(npc.routine.stops.at(-1), npc.npc);
    for (const stop of npc.routine.stops) {
      assert.ok(isWalkable(world.grid, stop.x, stop.z), npc.npc);
      assert.ok(inRegion(reachable, stop), npc.npc);
      const path: Vec2[] = findPath(world.grid, from, stop);
      assert.deepEqual(path.at(-1), { x: stop.x, z: stop.z }, npc.npc);
      for (const next of path) {
        assert.ok(lineWalkable(world.grid, from, next), npc.npc);
        from = next;
      }
    }
  }
});

void test('the lookout stops when clicked and resumes the same patrol after dialogue', (): void => {
  const world: World = withoutGlitches(worldIn(CONTENT, 'hideout', 1));
  const lookout: NpcState = person(world, 'warden_lookout');
  for (let step: number = 0; step < 100; step += 1) stepNpcs(world, DT);
  assert.equal(lookout.motion, 'stride');
  const location: Vec2 = { ...lookout.pos };
  const route: Vec2[] = [...lookout.route];
  stepWorld(world, [{ type: 'talk', npcId: lookout.id }], DT);
  for (let step: number = 0; step < APPROACH_LIMIT && world.dialogue === null; step += 1) stepWorld(world, [], DT);
  assert.equal(world.dialogue?.npcId, lookout.id);
  for (let step: number = 0; step < 30; step += 1) stepWorld(world, [], DT);
  assert.deepEqual(lookout.pos, location);
  assert.deepEqual(lookout.route, route);
  stepWorld(world, [{ type: 'dialogue_close' }], DT);
  for (let step: number = 0; step < 30; step += 1) stepWorld(world, [], DT);
  assert.equal(lookout.motion, 'stride');
  assert.ok(distance(lookout.pos, location) > 1);
});

void test('the porter pauses work through a service visit', (): void => {
  const world: World = withoutGlitches(worldIn(CONTENT, 'hideout', 1));
  stepWorld(world, [], DT);
  const porter: NpcState = person(world, 'warden_porter');
  for (let step: number = 0; step < 165; step += 1) stepNpcs(world, DT);
  assert.equal(porter.motion, 'stride');
  world.player.pos = { ...porter.pos };
  world.player.heard.push(...porter.def.talks.filter((talk): boolean => talk.once).map((talk): string => talk.id));
  stepWorld(world, [{ type: 'talk', npcId: porter.id }], DT);
  assert.equal(world.service?.kind, 'porter');
  const atDesk: Vec2 = { ...porter.pos };
  for (let step: number = 0; step < 30; step += 1) stepWorld(world, [], DT);
  assert.deepEqual(porter.pos, atDesk);
});

void test('Wick makes his Hideout rounds once freed', (): void => {
  const world: World = worldIn(CONTENT, 'hideout', 1);
  assert.ok(!world.npcs.some((npc: NpcState): boolean => npc.def.id === 'wick'));
  world.player.flags['wick_freed'] = 'freed';
  enterZone(world, zoneOf(CONTENT, 'hideout'), { type: 'start' });
  const wick: NpcState = person(world, 'wick');
  for (let step: number = 0; step < 225; step += 1) stepNpcs(world, DT);
  assert.ok(distance(wick.pos, wick.placement) > 1);
});

void test('the carpenter lays down the work animation during conversation and picks it back up', (): void => {
  const world: World = withoutGlitches(worldIn(CONTENT, 'hideout', 1));
  const carpenter: NpcState = person(world, 'camp_carpenter');
  const routine: NpcRoutineState = must(carpenter.routine, 'carpenter routine');
  stepWorld(world, [], DT);
  assert.equal(routine.action, 'chop');
  world.player.pos = { x: carpenter.pos.x + 1, z: carpenter.pos.z };
  stepWorld(world, [{ type: 'talk', npcId: carpenter.id }], DT);
  assert.equal(world.dialogue?.npcId, carpenter.id);
  assert.equal(routine.action, null);
  stepWorld(world, [{ type: 'dialogue_close' }], DT);
  assert.equal(routine.action, 'chop');
});

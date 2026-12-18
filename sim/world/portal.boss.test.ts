import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import type { NavGrid } from '../nav/grid.ts';
import { cellIndex, isWalkable, lineOfSight } from '../nav/grid.ts';
import type { SaveData } from '../save.ts';
import { readSave, toSave } from '../save.ts';
import { stepBosses } from './boss.ts';
import { createWorld } from './create.ts';
import { PORTAL, bossPortalSpot, portalEnds, stepBossPortals } from './portal.ts';
import type { PortalState } from './portal-types.ts';
import { stepWorld } from './step.ts';
import type { MonsterState, World, WorldEvent } from './types.ts';
import { enterZone, townZone } from './zones.ts';

const content: Content = loadContent();
const DT: number = 1 / 60;
const ARENA: string = 'keepers_gate';

function arena(seed: number = 9): World {
  const world: World = worldIn(content, 'hall_of_time', seed);
  enterZone(world, zoneOf(content, ARENA), { type: 'exit', exit: 'hall' });
  world.events = [];
  return world;
}

function bossOf(world: World): MonsterState {
  return must(world.monsters.find((monster: MonsterState): boolean => monster.alive && monster.def.boss !== null), 'boss');
}

function fell(world: World, monster: MonsterState): void {
  monster.alive = false;
  monster.life = 0;
  world.events.push({ type: 'death', actorId: monster.id, team: 'monster', pos: { x: monster.pos.x, z: monster.pos.z }, direction: { x: 0, z: 1 } });
  stepBosses(world);
  stepBossPortals(world);
}

function opened(world: World): PortalState {
  const portal: PortalState = must(world.portal, 'boss portal');
  assert.equal(portal.way, 'boss');
  return portal;
}

function run(world: World, seconds: number, first: Parameters<typeof stepWorld>[1] = []): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (let step: number = 0; step < Math.round(seconds / DT); step += 1) events.push(...stepWorld(world, step === 0 ? first : [], DT));
  return events;
}

void test('a falling boss opens a way to the Hideout beside the fight, on open ground the boss could see', (): void => {
  const world: World = arena();
  const boss: MonsterState = bossOf(world);
  const fallen = { x: boss.pos.x, z: boss.pos.z };
  fell(world, boss);
  const portal: PortalState = opened(world);
  assert.equal(portal.zone, ARENA);
  assert.equal(portal.reach, PORTAL.boss.reach);
  assert.ok(isWalkable(world.grid, portal.pos.x, portal.pos.z));
  assert.ok(lineOfSight(world.grid, fallen, portal.pos));
  assert.ok(distance(fallen, portal.pos) >= Math.min(...PORTAL.boss.away) - 1e-6);
  assert.ok(distance(fallen, portal.pos) <= Math.max(...PORTAL.boss.away) + 1e-6);
  assert.ok(world.events.some((event: WorldEvent): boolean => event.type === 'portal' && event.stage === 'opened' && event.zone === ARENA));
});

void test('a plain monster falling opens nothing', (): void => {
  const world: World = worldIn(content, 'under_hall', 7);
  const monster: MonsterState = must(world.monsters.find((candidate: MonsterState): boolean => candidate.alive && candidate.def.boss === null), 'monster');
  fell(world, monster);
  assert.equal(world.portal, null);
});

void test('the way stays shut while another boss in the zone still stands', (): void => {
  const world: World = arena();
  const boss: MonsterState = bossOf(world);
  const twin: MonsterState = { ...boss, id: boss.id + 1000 };
  world.monsters.push(twin);
  fell(world, boss);
  assert.equal(world.portal, null);
  fell(world, twin);
  opened(world);
});

void test('walking over the way does nothing; only a click on it travels, one way, to the Hideout', (): void => {
  const world: World = arena();
  fell(world, bossOf(world));
  const portal: PortalState = opened(world);
  world.player.pos = { x: portal.pos.x, z: portal.pos.z };
  run(world, 1);
  assert.equal(world.zone.id, ARENA);
  const events: WorldEvent[] = run(world, 1, [{ type: 'enter_portal' }]);
  assert.equal(world.zone.id, townZone(content).id);
  assert.ok(events.some((event: WorldEvent): boolean => event.type === 'zone_changed' && event.from === ARENA));
  assert.equal(world.portal, null);
  assert.deepEqual(portalEnds(world), []);
});

void test('the way closes when the hero leaves the arena by any other road', (): void => {
  const world: World = arena();
  fell(world, bossOf(world));
  opened(world);
  enterZone(world, zoneOf(content, 'hall_of_time'), { type: 'start' });
  assert.equal(world.portal, null);
});

void test('a boss way replaces a scroll portal left in another zone, which has no end in the arena', (): void => {
  const world: World = arena();
  world.portal = { way: 'scroll', zone: 'under_hall', pos: { x: 0, z: 0 }, respawn: { type: 'start' }, reach: 1.6, kept: null };
  assert.deepEqual(portalEnds(world), []);
  fell(world, bossOf(world));
  assert.equal(opened(world).zone, ARENA);
});

void test('the way and the fallen boss survive a save and a reload in the arena, and an old save reads as a scroll portal', (): void => {
  const world: World = arena();
  fell(world, bossOf(world));
  const portal: PortalState = opened(world);
  const save: SaveData = must(readSave(content, JSON.parse(JSON.stringify(toSave(world)))), 'save');
  assert.equal(save.portal?.way, 'boss');
  const back: World = createWorld(content, { seed: 3, save });
  assert.equal(back.zone.id, ARENA);
  const kept: PortalState = opened(back);
  assert.deepEqual(kept.pos, portal.pos);
  assert.ok(!back.monsters.some((monster: MonsterState): boolean => monster.alive && monster.def.boss !== null));
  const old: SaveData = must(readSave(content, { ...JSON.parse(JSON.stringify(toSave(world))), portal: { zone: ARENA, x: 1, z: 2, reach: 1.6, kept: null } }), 'old save');
  assert.equal(old.portal?.way, undefined);
  assert.equal(createWorld(content, { seed: 3, save: old }).portal?.way, 'scroll');
});

void test('in a corridor too narrow for its room the way still opens on walkable ground the boss can see', (): void => {
  const world: World = arena();
  const boss: MonsterState = bossOf(world);
  const ground: Uint8Array = new Uint8Array(world.grid.ground.length);
  for (let step: number = 0; step <= 5; step += world.grid.cellSize / 2) {
    const index: number = cellIndex(world.grid, boss.pos.x, boss.pos.z + step);
    if (index >= 0 && world.grid.ground[index] === 1) ground[index] = 1;
  }
  world.player.pos = { x: boss.pos.x, z: boss.pos.z + 5 };
  const corridor: NavGrid = { ...world.grid, ground };
  const cramped: World = { ...world, grid: corridor };
  const spot: Vec2 = bossPortalSpot(cramped, { x: boss.pos.x, z: boss.pos.z });
  assert.ok(isWalkable(corridor, spot.x, spot.z));
  assert.ok(lineOfSight(corridor, boss.pos, spot));
  assert.ok(distance(boss.pos, spot) >= PORTAL.boss.near - 1e-6);
});

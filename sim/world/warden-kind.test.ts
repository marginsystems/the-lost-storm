import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { WardenKind } from '../content/run-table-types.ts';
import type { Content } from '../content/types.ts';
import { readSave, toSave } from '../save.ts';
import { kill } from './combat.ts';
import { createWorld } from './create.ts';
import { LADDER } from './run-state.ts';
import { setOut } from './run-table.ts';
import type { RunSetup } from './run-types.ts';
import type { MonsterState, World } from './types.ts';
import { wardenKind, wardenKindOf, wardenTaken } from './warden-kind.ts';

const content: Content = loadContent();
const ZONE: string = 'dam_of_hours';
const FORGE: string = content.runTable.forge.condition;

function facing(depth: number, setup: Partial<RunSetup> = {}): { readonly world: World; readonly warden: MonsterState } {
  const world: World = worldIn(content, content.world.town, 9);
  world.player.level = 80;
  world.player.gold = 10_000_000;
  world.player.waypoints.push(ZONE);
  world.player.flags[content.runTable.forge.flag] = content.runTable.forge.value;
  world.run.bestDepth = depth;
  world.run.clears = depth;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  setOut(world, { zone: ZONE, depth, pins: [], ...setup });
  for (const monster of world.monsters.slice()) {
    if (world.runTrial?.wardenId !== null) break;
    if (monster.alive) kill(world, monster, { x: 0, z: 1 });
  }
  return { world, warden: must(world.monsters.find((monster: MonsterState): boolean => monster.id === world.runTrial?.wardenId), 'warden') };
}

void test('no advance a run can earn ever meets the same kind of Warden again, on any ground', (): void => {
  for (const zone of content.runTable.levels) {
    const met: Set<string> = new Set<string>();
    for (let depth: number = 1; depth <= content.runTable.depths.max; depth += 1) {
      const kind: WardenKind = must(wardenKind(content, { zone, depth, pins: [] }), 'kind');
      met.add(kind.id);
      for (let ahead: number = 1; ahead <= LADDER.maxSkip; ahead += 1) assert.notEqual(must(wardenKind(content, { zone, depth: depth + ahead, pins: [] }), 'next').id, kind.id);
    }
    assert.equal(met.size, content.runTable.wardens?.length);
  }
});

void test('every element a hero can strike with has a Warden that is weak to it', (): void => {
  const weak: Set<string> = new Set<string>((content.runTable.wardens ?? []).map((kind: WardenKind): string => kind.affinity.weakTo));
  for (const element of ['physical', 'storm', 'fire', 'shadow', 'tide']) assert.ok(weak.has(element), element);
});

void test('the Warden takes less from the element it resists and more from its weakness, and nobody else changes', (): void => {
  const { world, warden } = facing(12);
  const kind: WardenKind = must(wardenKindOf(world, warden), 'kind');
  assert.equal(wardenTaken(world, warden, kind.affinity.resists), 1 - kind.affinity.resist);
  assert.equal(wardenTaken(world, warden, kind.affinity.weakTo), 1 + kind.affinity.weakness);
  const other: MonsterState = { ...warden, id: -1 };
  assert.equal(wardenTaken(world, other, kind.affinity.weakTo), 1);
});

void test('a Warden never rolls a modifier its kind goes without, and one you pinned still counts', (): void => {
  for (let depth: number = 12; depth <= 17; depth += 1) {
    const { world, warden } = facing(depth);
    const kind: WardenKind = must(wardenKindOf(world, warden), 'kind');
    assert.ok(warden.def.mods.length > 0);
    assert.deepEqual(warden.def.mods.filter((mod: string): boolean => kind.without.includes(mod)), [], kind.id);
  }
  const pinned: MonsterState = facing(12, { pins: [{ condition: 'mending', pick: null }] }).warden;
  assert.ok(pinned.def.mods.includes('mending'));
});

void test('the Clockforge keeps its own Warden, and a ground outside the table has none', (): void => {
  assert.equal(wardenKind(content, { zone: ZONE, depth: 12, pins: [{ condition: FORGE, pick: null }] }), null);
  assert.equal(wardenKind(content, { zone: 'nowhere', depth: 12, pins: [] }), null);
  const { world, warden } = facing(12, { pins: [{ condition: FORGE, pick: null }] });
  assert.equal(wardenKindOf(world, warden), null);
  assert.equal(wardenTaken(world, warden, 'fire'), 1);
});

void test('a run saved before Warden kinds loads and meets the kind its ground and depth name', (): void => {
  const { world } = facing(12);
  const raw: unknown = JSON.parse(JSON.stringify(toSave(world)));
  const save = must(readSave(content, raw), 'save');
  assert.deepEqual(save.run.active, { zone: ZONE, depth: 12, pins: [] });
  const copy: World = createWorld(content, { save, seed: 3, opening: false });
  assert.equal(must(wardenKind(content, must(copy.run.active, 'active')), 'kind').id, must(wardenKind(content, { zone: ZONE, depth: 12, pins: [] }), 'kind').id);
});

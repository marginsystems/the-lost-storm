import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, MonsterDef } from '../content/types.ts';
import { kill } from './combat.ts';
import { shieldOf } from './descent-pack.ts';
import { setOut } from './run-table.ts';
import type { MonsterState, World } from './types.ts';

const content: Content = loadContent();
const DAM: string = 'dam_of_hours';

function bare(from: Content): Content {
  const monsters: ReadonlyMap<string, MonsterDef> = new Map<string, MonsterDef>([...from.monsters].map(([id, monster]): readonly [string, MonsterDef] => [id, { ...monster, guard: null }]));
  return { ...from, monsters };
}

function wardenOn(given: Content, seed: number): MonsterState {
  const world: World = worldIn(given, given.world.town, seed);
  world.player.level = given.runTable.minLevel;
  world.player.gold = 100000;
  world.player.waypoints.push(DAM);
  world.player.visited.push(DAM);
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  setOut(world, { zone: DAM, depth: 1, pins: [] });
  for (const monster of world.monsters.slice()) {
    if (world.runTrial?.wardenId !== null) break;
    if (monster.alive) kill(world, monster, { x: 1, z: 0 });
  }
  return must(world.monsters.find((monster: MonsterState): boolean => monster.id === world.runTrial?.wardenId), 'a warden');
}

void test('a Depth Warden behind a shield has less life behind it, by what the shield is worth', (): void => {
  let shielded: number = 0;
  for (let seed: number = 1; seed <= 8; seed += 1) {
    const warden: MonsterState = wardenOn(content, seed);
    const open: MonsterState = wardenOn(bare(content), seed);
    assert.equal(warden.def.id, open.def.id);
    assert.ok(Math.abs(open.maxLife / warden.maxLife - shieldOf(warden.def.guard)) < 0.01, `${warden.def.id} ${open.maxLife} ${warden.maxLife}`);
    if (warden.def.guard !== null) shielded += 1;
  }
  assert.ok(shielded > 0);
});

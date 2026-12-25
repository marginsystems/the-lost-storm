import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { ModPair } from '../content/rank-types.ts';
import type { WardenKind } from '../content/run-table-types.ts';
import type { Content } from '../content/types.ts';
import { kill } from './combat.ts';
import { rankContent } from './run-shape.ts';
import { shapingOf } from './run-state.ts';
import { setOut } from './run-table.ts';
import type { MonsterState, World } from './types.ts';

const content: Content = loadContent();
const own: readonly ModPair[] = must(content.runTable.apart, 'pairs of the Descent');
const kinds: readonly WardenKind[] = must(content.runTable.wardens, 'warden kinds');
const forge = content.runTable.forge;
const ZONE: string = 'dam_of_hours';
const SEEDS: number = 16;

function wardenOf(seed: number, forged: boolean): MonsterState {
  const world: World = worldIn(content, content.world.town, seed);
  world.player.level = 80;
  world.player.gold = 1_000_000;
  world.player.waypoints.push(ZONE);
  world.player.flags[forge.flag] = forge.value;
  world.run.bestDepth = 50;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  setOut(world, { zone: ZONE, depth: 50, pins: forged ? [{ condition: forge.condition, pick: null }] : [] });
  for (const enemy of world.monsters.slice()) {
    if (world.runTrial?.wardenId !== null) break;
    if (enemy.alive && enemy.def.boss === null) kill(world, enemy, { x: 0, z: 1 });
  }
  return must(world.monsters.find((monster: MonsterState): boolean => monster.id === world.runTrial?.wardenId), 'warden');
}

void test('no Warden holds two powers the Descent keeps apart, with or without the Clockforge', (): void => {
  for (const forged of [true, false]) {
    for (let seed: number = 1; seed <= SEEDS; seed += 1) {
      const mods: readonly string[] = wardenOf(seed, forged).def.mods;
      assert.ok(mods.length > 0);
      for (const pair of own) assert.ok(!pair.every((id: string): boolean => mods.includes(id)), mods.join(' '));
    }
  }
});

void test('a power a Warden never has keeps no other power away from it', (): void => {
  const shaping = shapingOf(content, { zone: ZONE, depth: 50, pins: [] });
  for (const kind of kinds) {
    const pairs: readonly ModPair[] = must(rankContent(content, shaping, kind.without).packRanks.apartFirst?.[0], 'the pairs tried first');
    for (const pair of own) assert.equal(pairs.includes(pair), !pair.some((id: string): boolean => kind.without.includes(id)), `${kind.id} ${pair.join(' ')}`);
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { forgeSignature, forgeTarget, rollLeaned, slotOf } from '../items.ts';
import { createRng } from '../rng.ts';
import { readSave, toSave } from '../save.ts';
import { clockSpots, livingClocks } from './clockforge.ts';
import { kill } from './combat.ts';
import { stepMonster } from './monsters.ts';
import { setOut, setupProblem } from './run-table.ts';
import type { ForgeClear, RunSetup } from './run-types.ts';
import type { MonsterState, World } from './types.ts';

const content: Content = loadContent();
const forge = content.runTable.forge;
const setup: RunSetup = { zone: 'dam_of_hours', depth: 10, pins: [{ condition: forge.condition, pick: null }] };

function enter(): World {
  const world: World = worldIn(content, content.world.town, 22);
  world.player.level = 76;
  world.player.gold = 1000000;
  world.player.waypoints.push(setup.zone);
  world.run.bestDepth = 9;
  world.run.clears = 9;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  assert.equal(setupProblem(world, setup), 'pins');
  assert.equal(setupProblem(world, { ...setup, pins: [] }), null);
  world.player.flags[forge.flag] = forge.value;
  assert.equal(setupProblem(world, setup), null);
  setOut(world, setup);
  for (const enemy of world.monsters.slice()) {
    if (world.runTrial?.wardenId !== null) break;
    if (enemy.alive && enemy.def.boss === null) kill(world, enemy, { x: 0, z: 1 });
  }
  return world;
}

void test('the final hunt offers destructible, telegraphed clocks and one ticketed rare on victory', (): void => {
  const world: World = enter();
  const warden: MonsterState = must(world.monsters.find((monster): boolean => monster.id === world.runTrial?.wardenId), 'warden');
  assert.equal(warden.def.name, 'The Last Hour');
  const clocks: MonsterState[] = livingClocks(world);
  assert.equal(clocks.length, 3);
  const clock: MonsterState = must(clocks[0], 'first clock');
  for (let i: number = 0; i < 240 && clock.action === null; i += 1) stepMonster(world, clock, 1 / 60);
  assert.ok(world.events.some((event): boolean => event.type === 'skill_start' && event.actorId === clock.id && event.windup > 0));
  kill(world, clock, { x: 0, z: 1 });
  assert.equal(livingClocks(world).length, 2);
  world.ledger.tickets.push(...Array.from({ length: 10 }, (_, index: number) => ({ seed: index + 1, id: index + 1 })));
  kill(world, warden, { x: 0, z: 1 });
  assert.equal(livingClocks(world).length, 0);
  assert.equal(world.run.active, null);
  assert.equal(world.run.bestDepth, 10);
  const record: ForgeClear = must(world.run.forge?.[0], 'clear');
  assert.equal(record.standing, 2);
  assert.ok(!forgeSignature(content, record));
  const claims = world.ledger.claims.filter((claim): boolean => claim.source.kind === 'forge');
  assert.equal(claims.length, 1);
  const claim = must(claims[0], 'ticket');
  const reward = must(world.ground.find((entry): boolean => entry.content.kind === 'item' && entry.content.item.uid === claim.uid), 'rare');
  assert.ok(reward.content.kind === 'item');
  assert.equal(reward.content.item.rarity, 'rare');
  assert.equal(slotOf(content, reward.content.item), forgeTarget(content, setup.zone, 1)?.slot);
  const save = must(readSave(content, toSave(world)), 'save');
  assert.deepEqual(save.run.forge, [record]);
  assert.equal(readSave(content, { ...save, run: { ...save.run, forge: [{ ...record, standing: 99 }] } })?.run.forge, undefined);
});

void test('all seven targets roll their signature on an intact or third hunt and preserve distinct lines', (): void => {
  for (const zone of content.runTable.levels) {
    for (const number of [1, 3]) {
      const clear: ForgeClear = { zone, number, depth: 1, standing: number === 3 ? 0 : 1, total: 1 };
      const target = must(forgeTarget(content, zone, number), zone);
      const item = must(rollLeaned(content, createRng(number), 1, 60, { zone, base: null, rarity: 'rare', floor: null, forge: clear }, 1), 'rare');
      assert.equal(slotOf(content, item), target.slot);
      const stats = item.affixes.map((line) => content.affixes.get(line.affix)?.stat);
      assert.equal(stats[0], target.stat);
      assert.equal(new Set(stats).size, stats.length);
    }
  }
});

void test('clock positions replay on the same ground and change with the seed', (): void => {
  const world = enter();
  const spots = (seed: number): ReturnType<typeof clockSpots> => clockSpots(world, world.player.pos, world.player.pos, seed, 3);
  assert.deepEqual(spots(2), spots(2));
  assert.notDeepEqual(spots(2), spots(9));
});

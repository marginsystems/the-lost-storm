import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roadContent, roadZone } from '../test/road-support.ts';
import { must } from '../test/support.ts';
import type { Bot } from '../sim/bot.ts';
import { botFight, createBot } from '../sim/bot.ts';
import type { ZoneDef } from '../sim/content/types.ts';
import { createWorld } from '../sim/world/create.ts';
import type { MonsterState, World } from '../sim/world/types.ts';
import { enterZone } from '../sim/world/zones.ts';
import { rouse } from './simulate-cave.ts';

const SLEEPER: string = 'fissure_crawler';

function besideSleeper(count: number = 1): { readonly bot: Bot; readonly sleeper: MonsterState } {
  const zone: ZoneDef = roadZone({ packs: [{ x: 7, z: 2, when: [], members: [{ monster: SLEEPER, count, mods: [] }] }] });
  const world: World = createWorld(roadContent(zone), { seed: 3, save: null });
  enterZone(world, zone, { type: 'start' });
  return { bot: createBot(world), sleeper: must(world.monsters.find((monster: MonsterState): boolean => monster.def.id === SLEEPER), 'the sleeper') };
}

void test('a monster that sleeps does not notice the bot, and a plain fight leaves it asleep', (): void => {
  const { bot, sleeper } = besideSleeper();
  assert.notEqual(sleeper.def.dormant, null);
  botFight(bot, (): boolean => false, null);
  assert.equal(sleeper.aggro, false);
  assert.equal(sleeper.alive, true);
});

void test('the bot strikes a sleeper it walked up to, so the run goes on', (): void => {
  const { bot, sleeper } = besideSleeper();
  rouse(bot, sleeper.pos);
  assert.ok(sleeper.aggro || !sleeper.alive);
});

void test('the bot leaves a sleeper alone that lies away from where it walked', (): void => {
  const { bot, sleeper } = besideSleeper();
  const before: number = bot.world.time;
  rouse(bot, { x: sleeper.pos.x + 30, z: sleeper.pos.z });
  assert.equal(sleeper.aggro, false);
  assert.equal(bot.world.time, before);
});

void test('with several of one kind asleep, the bot stops trying as soon as one of them is up', (): void => {
  const { bot } = besideSleeper(3);
  const pack: readonly MonsterState[] = bot.world.monsters.filter((monster: MonsterState): boolean => monster.def.id === SLEEPER);
  const last: MonsterState = must(pack[pack.length - 1], 'the last of the pack');
  rouse(bot, last.pos);
  assert.ok(pack.some((monster: MonsterState): boolean => monster.aggro || !monster.alive));
  assert.ok(bot.world.time < 10);
});

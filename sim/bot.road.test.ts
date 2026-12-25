import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../test/support.ts';
import type { Bot } from './bot.ts';
import { BOT, botWalkTo, createBot } from './bot.ts';
import { BOT_WAY, nextCorner, wayLeft, wholeWay } from './bot-way.ts';
import type { BotWay } from './bot-way.ts';
import { loadContent } from './content/content.ts';
import type { Content, ZoneExit } from './content/types.ts';
import { distance } from './math.ts';
import type { World } from './world/types.ts';

const content: Content = loadContent();
const CAVES: readonly (readonly [string, string])[] = [['under_hall', 'under_hall_2'], ['under_hall_2', 'under_hall_3'], ['under_hall_3', 'lava_depths']];

function emptied(zone: string): World {
  const world: World = worldIn(content, zone, 3);
  world.monsters = [];
  world.zone = { ...world.zone, packs: [] };
  return world;
}

for (const [cave, below] of CAVES) {
  void test(`the bot finds its way from one end of ${cave} to the way down, longer than one walk may take`, (): void => {
    const world: World = emptied(cave);
    const bot: Bot = createBot(world);
    const exit: ZoneExit = must(world.zone.exits.find((candidate: ZoneExit): boolean => candidate.to === below), 'the way down');
    const start: number = world.time;
    assert.equal(botWalkTo(bot, cave, { x: exit.x, z: exit.z }, exit.radius + 1), true);
    assert.ok(world.time - start > BOT.walkLimit, `${(world.time - start).toFixed(0)} s`);
  });
}

void test('the bot still gives up on a place it cannot get nearer to', (): void => {
  const world: World = emptied('hall_of_time');
  const start: number = world.time;
  assert.equal(botWalkTo(createBot(world), 'hall_of_time', { x: -40, z: -40 }, 1), false);
  assert.ok(world.time - start < BOT.walkLimit * 2);
});

void test('a way is followed corner by corner, and the last leg is left to the real goal', (): void => {
  const way: BotWay = { corners: [{ x: 1, z: 0 }, { x: 6, z: 0 }, { x: 6, z: 8 }] };
  assert.equal(wayLeft(way, { x: 0, z: 0 }), 14);
  assert.deepEqual(nextCorner(way, { x: 0, z: 0 }), { x: 6, z: 0 });
  assert.equal(nextCorner(way, { x: 6 - BOT_WAY.corner, z: 0 }), null);
});

void test('a whole way through a cave ends at the way down', (): void => {
  const world: World = emptied('under_hall');
  const exit: ZoneExit = must(world.zone.exits.find((candidate: ZoneExit): boolean => candidate.to === 'under_hall_2'), 'the way down');
  const last = must(wholeWay(world.grid, world.player.pos, exit).corners.at(-1), 'a last corner');
  assert.ok(distance(last, exit) <= exit.radius);
});

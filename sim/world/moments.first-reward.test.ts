import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, echoesOf, run, slay, standAt } from '../../test/moment-support.ts';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { slotOf } from '../items.ts';
import { createWorld } from './create.ts';
import type { LootTicket } from './ledger.ts';
import { giveTickets } from './ledger.ts';
import { forceStrike } from './moments.ts';
import { stepWorld } from './step.ts';
import type { ItemInstance, MomentState, World, WorldEvent } from './types.ts';
import { enterZone } from './zones.ts';

const CONTENT: Content = loadContent();
const HEROES: readonly string[] = ['man', 'woman'];
const SEEDS: number = 20;
const TICKETS: number = 12;

function winFirst(hero: string, seed: number, tickets: boolean): WorldEvent[] {
  const world: World = createWorld(CONTENT, { seed, save: null, hero });
  enterZone(world, must(CONTENT.zones.get('hall_of_time'), 'the Hall'), { type: 'start' });
  if (tickets) giveTickets(world, Array.from({ length: TICKETS }, (_: unknown, index: number): LootTicket => ({ id: index + 1, seed: seed * TICKETS + index })));
  world.monsters = [];
  world.player.invulnerable = 1e9;
  standAt(world, { x: 14, z: 30 });
  run(world, DT * 3);
  standAt(world, { x: 32, z: 30 });
  const moment: MomentState = must(forceStrike(world, { x: 38, z: 30 }, 'first_fire'), 'the first strike');
  run(world, CONTENT.moments.telegraph + DT * 2);
  standAt(world, moment.pos);
  run(world, 2);
  slay(world, echoesOf(world, moment));
  for (let tick: number = 0; tick < 300; tick += 1) {
    const events: WorldEvent[] = stepWorld(world, [], DT);
    if (moment.outcome !== null) return [...events, ...stepWorld(world, [], DT)];
  }
  return [];
}

function itemsIn(events: readonly WorldEvent[]): ItemInstance[] {
  return events.flatMap((event: WorldEvent): ItemInstance[] => (event.type === 'drop' && event.ground.content.kind === 'item' ? [event.ground.content.item] : []));
}

void test('the first win always leaves one item, whoever woke, with and without loot tickets', (): void => {
  for (const hero of HEROES) {
    for (const tickets of [true, false]) {
      for (let seed: number = 1; seed <= SEEDS; seed += 1) assert.equal(itemsIn(winFirst(hero, seed, tickets)).length, 1, `${hero}, seed ${seed}, ${tickets ? 'with' : 'without'} tickets`);
    }
  }
});

void test('with tickets that item is the first one of the hero: magic, and for an empty slot', (): void => {
  for (let seed: number = 1; seed <= SEEDS; seed += 1) {
    const item: ItemInstance = must(itemsIn(winFirst('woman', seed, true))[0], 'the first item');
    assert.equal(item.rarity, CONTENT.player.firstDrop.rarity);
    assert.notEqual(slotOf(CONTENT, item), null);
  }
});

void test('the point of the first moment follows the points of the level at once', (): void => {
  const points: number[] = winFirst('man', 1, true).flatMap((event: WorldEvent): number[] => (event.type === 'chart_point' ? [event.points] : []));
  assert.deepEqual(points, [CONTENT.chart.pointsPerLevel, 1]);
});

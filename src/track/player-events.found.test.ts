import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content } from '../../test/backend-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { makeItem } from '../../sim/world/ledger.ts';
import type { GroundItem, ItemInstance, World } from '../../sim/world/types.ts';
import { worldEvents } from './player-events.ts';

const AT: number = 1_800_000_000_000;

function lying(world: World, find: string | null): GroundItem {
  const item: ItemInstance = must(makeItem(world, 1, 'rusted_blade', null, { kind: 'find', find: 'blade', zone: world.zone.id }), 'blade');
  return { id: 900, pos: { ...world.player.pos }, from: { ...world.player.pos }, content: { kind: 'item', item }, age: 0, kept: false, find };
}

void test('a find taken in the mist is reported by its own name, whatever quest is active, and plain loot is not', (): void => {
  const world: World = worldIn(content, 'between', 7);
  for (const find of ['journal', 'blade']) assert.deepEqual(worldEvents([{ type: 'pickup', hero: world.player.id, ground: lying(world, find) }], world, AT)[0]?.fields, { stage: 'found', find });
  assert.deepEqual(worldEvents([{ type: 'pickup', hero: world.player.id, ground: lying(world, null) }], world, AT), []);
  assert.deepEqual(worldEvents([{ type: 'pickup', hero: world.player.id + 1, ground: lying(world, 'blade') }], world, AT), []);
});

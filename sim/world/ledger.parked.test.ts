import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { generateItem } from '../items.ts';
import { confirmItem, reserveItem } from './ledger.ts';
import type { LedgerItem } from './ledger.ts';
import { parkZone, restoreKept } from './portal-keep.ts';
import type { GroundItem, ItemInstance, World } from './types.ts';

const content: Content = loadContent();
const ID: string = 'itm_AAAAAAAAAAAAAAAAAAAAAA';

void test('a verified answer for a drop left in a parked portal zone is kept and still there on return', (): void => {
  const world: World = worldIn(content, content.world.start, 7);
  world.portal = { way: 'scroll', zone: world.zone.id, pos: { x: 0, z: 0 }, respawn: { type: 'start' }, reach: 1, kept: null };
  const item: ItemInstance = { ...must(generateItem(content, world.rng, world.nextItemUid, 3, null, null), 'item'), pendingTicket: 41 };
  const drop: GroundItem = { id: 900, pos: { x: 1, z: 1 }, from: { x: 1, z: 1 }, content: { kind: 'item', item }, find: null, age: 0, kept: false, discarded: false };
  world.ground = [drop];
  parkZone(world);
  world.ground = [];
  const minted: LedgerItem = { id: ID, base: item.base, rarity: item.rarity, level: item.level, affixes: item.affixes };
  assert.equal(confirmItem(world, item.uid, minted, 41), true);
  assert.equal(reserveItem(world, item.uid, 41, true), false);
  assert.equal(restoreKept(world), true);
  const back: GroundItem = must(world.ground[0], 'restored drop');
  assert.equal(back.content.kind === 'item' ? back.content.item.ledger : null, ID);
  assert.equal(back.content.kind === 'item' ? back.content.item.pendingTicket : 0, undefined);
});

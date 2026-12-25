import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector2 } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { GroundItem, ItemInstance, World } from '../sim/world/types.ts';
import { worldIn } from '../test/support.ts';
import { createGroundTargets } from './input-targets.ts';
import type { GroundTargets } from './input-targets.ts';

const SPOT = { x: 10, z: 30 } as const;

function lying(id: number, x: number): GroundItem {
  const item: ItemInstance = { uid: id, base: 'saltworn_shirt', rarity: 'common', level: 1, affixes: [], ledger: null };
  return { id, pos: { x, z: SPOT.z }, from: { x, z: SPOT.z }, content: { kind: 'item', item }, find: null, age: 0, kept: false };
}

function pointing(unseen: (ground: GroundItem) => boolean): GroundTargets {
  const world: World = worldIn(loadContent(), 'hall_of_time', 1);
  world.ground.length = 0;
  world.ground.push(lying(1, SPOT.x));
  return createGroundTargets(world, new Vector2(), { placeAt: (): null => null, unseen }, (): boolean => false);
}

void test('an item is pointed at only once it is in sight', (): void => {
  let hidden: boolean = true;
  const targets: GroundTargets = pointing((): boolean => hidden);
  assert.equal(targets.itemAt(SPOT), null);
  hidden = false;
  assert.equal(targets.itemAt(SPOT)?.id, 1);
});

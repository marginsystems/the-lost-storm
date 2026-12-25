import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { ServiceKind } from '../../sim/content/trade-types.ts';
import type { Content, ItemSlot } from '../../sim/content/types.ts';
import { generateItem, isStoryItem, slotOf } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { noBetterThanWorn } from './better-marks.ts';
import { focusOf } from './gear-focus.ts';
import { everyVerdict, wearVerdict } from './item-tooltip.ts';
import type { Weighed } from './worse-than-worn.ts';
import { mightBeWorse, worseUids } from './worse-than-worn.ts';

const content: Content = loadContent();

function made(base: string | null, rarity: string, uid: number, seed: number = uid): ItemInstance {
  return must(generateItem(content, createRng(seed), uid, 60, base, rarity), `${base ?? 'any'}/${rarity}`);
}

function piece(uid: number, rarity: string, slot: ItemSlot): ItemInstance {
  for (let seed: number = uid * 100; seed < uid * 100 + 200; seed += 1) {
    const item: ItemInstance = made(null, rarity, uid, seed);
    if (slotOf(content, item) === slot && !isStoryItem(content, item)) return item;
  }
  throw new Error(`no ${rarity} ${slot}`);
}

function at(kind: ServiceKind | null, bag: readonly ItemInstance[]): World {
  const world: World = worldIn(content, content.world.start, 3);
  world.player.inventory = world.player.inventory.map((_: ItemInstance | null, index: number): ItemInstance | null => bag[index] ?? null);
  world.player.equipped.weapon = made('warden_shortsword', 'magic', 900);
  world.player.equipped.chest = piece(901, 'magic', 'chest');
  world.player.equipped.charm = made('gale_charm', 'magic', 902);
  world.service = kind === null ? null : { kind, owner: 'any', anchor: { x: 0, z: 0 } };
  return world;
}

function weighed(worse: readonly number[], better: readonly number[] = []): Weighed {
  return { has: (uid: number): boolean => worse.includes(uid), knows: (uid: number): boolean => worse.includes(uid) || better.includes(uid) };
}

void test('the pick is the common and magic pieces weighed as no better, in the order of the bag', (): void => {
  const world: World = at('vendor', [piece(1, 'common', 'chest'), piece(2, 'magic', 'chest'), piece(3, 'common', 'charm')]);
  assert.deepEqual(worseUids(world, weighed([3, 1], [2])), [1, 3]);
});

void test('rare, legendary, unread, story and usable things and a piece with a pending ticket are never picked', (): void => {
  const plain = { rarity: 'common', ledger: null, level: 1, affixes: [] } as const;
  const scroll: string = must([...content.itemBases.values()].find((base): boolean => base.use !== null), 'a scroll').id;
  const bag: readonly ItemInstance[] = [
    piece(1, 'rare', 'chest'),
    piece(2, 'stormtouched', 'chest'),
    { ...piece(3, 'magic', 'chest'), unidentified: true },
    { ...plain, uid: 4, base: 'worn_journal' },
    { ...plain, uid: 5, base: scroll },
    { ...piece(6, 'common', 'chest'), pendingTicket: 12 },
  ];
  const world: World = at('vendor', bag);
  assert.deepEqual(bag.map((item: ItemInstance): boolean => mightBeWorse(world, item)), [false, false, false, false, false, false]);
  assert.deepEqual(worseUids(world, weighed([1, 2, 3, 4, 5, 6])), []);
});

void test('a piece for a slot with nothing worn in it is never picked', (): void => {
  const world: World = at('vendor', [piece(1, 'common', 'charm')]);
  assert.deepEqual(worseUids(world, weighed([1])), [1]);
  world.player.equipped.charm = null;
  assert.deepEqual(worseUids(world, weighed([1])), []);
});

void test('only a weapon of the worn weapon group is picked, so a second weapon stays', (): void => {
  const world: World = at('vendor', [made('warden_shortsword', 'common', 1), made('hand_crossbow', 'common', 2), made('driftwood_staff', 'magic', 3)]);
  assert.deepEqual(worseUids(world, weighed([1, 2, 3])), [1]);
});

void test('nothing is picked before every candidate is weighed, nor away from a trader', (): void => {
  const bag: readonly ItemInstance[] = [piece(1, 'common', 'chest'), piece(2, 'magic', 'chest')];
  assert.deepEqual(worseUids(at('vendor', bag), weighed([1])), []);
  for (const kind of [null, 'stash', 'identify'] as const) assert.deepEqual(worseUids(at(kind, bag), weighed([1, 2])), []);
});

void test('a piece that Balanced calls better stays whatever the player compares by, and so does one the chosen comparison calls better', (): void => {
  const world: World = at('vendor', []);
  world.player.level = 60;
  world.player.equipped.charm = piece(903, 'rare', 'charm');
  world.player.equipped.chest = piece(904, 'rare', 'chest');
  let savedFromFocus: number = 0;
  let savedByFocus: number = 0;
  let picked: number = 0;
  for (let uid: number = 1; uid <= 400; uid += 1) {
    const item: ItemInstance = made(null, 'magic', uid);
    const balanced = wearVerdict({ world }, item);
    for (const priority of ['damage', 'survival'] as const) {
      const api = { world };
      focusOf(api).priority = priority;
      const chosen = wearVerdict(api, item);
      const low = (kind: typeof chosen): boolean => kind === 'worse' || kind === 'same';
      assert.equal(noBetterThanWorn(api, item), low(balanced) && low(chosen));
      if (low(chosen) && !low(balanced)) savedFromFocus += 1;
      if (!low(chosen) && low(balanced)) savedByFocus += 1;
      if (noBetterThanWorn(api, item)) picked += 1;
    }
  }
  assert.ok(savedFromFocus > 0 && savedByFocus > 0 && picked > 0, `${savedFromFocus} ${savedByFocus} ${picked}`);
});

void test('with one skill chosen to compare by, the best skill is weighed as well', (): void => {
  const world: World = at('vendor', []);
  const api = { world };
  const item: ItemInstance = made('gale_charm', 'magic', 1);
  assert.equal(everyVerdict(api, item).length, 2);
  focusOf(api).attack = 0;
  const kinds = everyVerdict(api, item);
  assert.equal(kinds.length, 4);
  assert.equal(kinds[2], wearVerdict({ world }, item));
});

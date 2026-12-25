import assert from 'node:assert/strict';
import { test } from 'node:test';
import { made, played, saveContent } from '../../test/save-support.ts';
import { must } from '../../test/support.ts';
import type { Content, ObjectiveDef, QuestDef, ZoneDef } from '../content/types.ts';
import type { SaveData } from '../save.ts';
import { memberSave, parseSaveText, toSave } from '../save.ts';
import { createWorld } from './create.ts';
import { pickUp } from './finds.ts';
import { dropOnGround } from './ground.ts';
import { joinParty, leaveParty } from './party-join.ts';
import { stepQuests } from './quests.ts';
import type { GroundItem, ItemInstance, PlayerState, World } from './types.ts';
import { enterZone } from './zones.ts';

const STEP: ObjectiveDef = { id: 'one', type: 'reach', zone: 'outpost', x: 0, z: 0, radius: 500, text: '', waiting: '', when: [], sets: {}, gift: { items: 1, rarity: 'magic' } };
const GIVING: QuestDef = { id: 'giving', name: 'Giving', requires: [], when: [], objectives: [STEP] };
const CONTENT: Content = { ...saveContent, quests: new Map<string, QuestDef>([[GIVING.id, GIVING]]) };

function zoneOf(id: string): ZoneDef {
  return must(CONTENT.zones.get(id), id);
}

function start(): World {
  const world: World = createWorld(CONTENT, { seed: 2, save: null });
  enterZone(world, zoneOf('outpost'), { type: 'start' });
  world.ground = [];
  return world;
}

function itemOf(ground: GroundItem): ItemInstance {
  assert.ok(ground.content.kind === 'item');
  return ground.content.item;
}

function onlyGift(world: World): GroundItem {
  assert.equal(world.ground.length, 1);
  return must(world.ground[0], 'the gift');
}

function given(): World {
  const world: World = start();
  stepQuests(world);
  assert.equal(world.player.quests[GIVING.id], 1);
  return world;
}

function reload(world: World): World {
  return createWorld(CONTENT, { seed: 8, save: must(parseSaveText(CONTENT, JSON.stringify(toSave(world))), 'save') });
}

function party(): { readonly world: World; readonly guest: PlayerState } {
  const world: World = start();
  world.player.quests[GIVING.id] = 1;
  const guest: PlayerState = joinParty(world, null, { x: world.player.pos.x + 2, z: world.player.pos.z });
  stepQuests(world);
  return { world, guest };
}

void test('a quest gift left on the ground is still there after a reload and in the next zone, until it is picked up', (): void => {
  const world: World = given();
  const gift: ItemInstance = itemOf(onlyGift(world));
  const again: World = reload(world);
  assert.deepEqual(itemOf(onlyGift(again)), gift);
  enterZone(again, zoneOf('hideout'), { type: 'start' });
  const moved: GroundItem = onlyGift(again);
  assert.deepEqual(itemOf(moved), gift);
  assert.equal(moved.owner, undefined);
  pickUp(again, moved);
  assert.deepEqual(again.ground, []);
  assert.ok(again.player.inventory.some((item: ItemInstance | null): boolean => item?.uid === gift.uid));
  assert.deepEqual(toSave(again).spilled, []);
});

void test('a guest keeps the gift it earned when the party changes zone, and nobody else can take it', (): void => {
  const { world, guest } = party();
  const gift: ItemInstance = itemOf(onlyGift(world));
  enterZone(world, zoneOf('hideout'), { type: 'start' });
  const moved: GroundItem = onlyGift(world);
  assert.equal(moved.owner, guest.id);
  assert.equal(moved.kept, true);
  pickUp(world, moved, world.player);
  assert.equal(onlyGift(world), moved);
  pickUp(world, moved, guest);
  assert.deepEqual(world.ground, []);
  assert.ok(guest.inventory.some((item: ItemInstance | null): boolean => item?.uid === gift.uid));
});

void test('a gift on the ground is saved with the hero who earned it, beside what that hero had lying before, under a number of its own', (): void => {
  const { world, guest } = party();
  const gift: ItemInstance = itemOf(onlyGift(world));
  const before: ItemInstance = made('gale_charm', 'magic', gift.uid);
  const base: SaveData = { ...toSave(played()), spilled: [before] };
  assert.deepEqual(toSave(world).spilled, []);
  const save: SaveData = memberSave(world, guest, base);
  assert.deepEqual(save.spilled.map((item: ItemInstance): string => item.base), [before.base, gift.base]);
  const uids: readonly number[] = save.spilled.map((item: ItemInstance): number => item.uid);
  assert.equal(new Set<number>(uids).size, 2);
  assert.ok(save.nextItemUid > Math.max(...uids));
  assert.deepEqual(memberSave(world, guest, base), save);
  pickUp(world, onlyGift(world), guest);
  assert.deepEqual(memberSave(world, guest, base).spilled, [before]);
});

void test('a guest who leaves takes the gift along in the save made on the way out, and nothing stays for the others', (): void => {
  const { world, guest } = party();
  const gift: ItemInstance = itemOf(onlyGift(world));
  const save: SaveData = memberSave(world, guest, toSave(played()));
  leaveParty(world, guest.id);
  assert.deepEqual(save.spilled.map(({ base, affixes }: ItemInstance): Pick<ItemInstance, 'base' | 'affixes'> => ({ base, affixes })), [{ base: gift.base, affixes: gift.affixes }]);
  assert.deepEqual(world.ground, []);
});

void test('a gift whose owner is gone falls to the first hero in the next zone', (): void => {
  const world: World = given();
  const gift: ItemInstance = itemOf(onlyGift(world));
  onlyGift(world).owner = world.nextId + 100;
  enterZone(world, zoneOf('hideout'), { type: 'start' });
  const moved: GroundItem = onlyGift(world);
  assert.equal(moved.owner, undefined);
  pickUp(world, moved);
  assert.deepEqual(world.ground, []);
  assert.ok(world.player.inventory.some((item: ItemInstance | null): boolean => item?.uid === gift.uid));
});

void test('what lay kept for the first hero before the party formed stays that hero\'s own', (): void => {
  const world: World = reload(given());
  const guest: PlayerState = joinParty(world, null, world.player.pos);
  const [kept]: readonly GroundItem[] = world.ground;
  assert.equal(must(kept, 'the gift').owner, world.player.id);
  const loose: GroundItem = dropOnGround(world, world.player.pos, { kind: 'gold', amount: 5 });
  assert.equal(loose.owner, undefined);
  assert.equal(toSave(world).spilled.length, 1);
  assert.deepEqual(memberSave(world, guest, toSave(played())).spilled, []);
});

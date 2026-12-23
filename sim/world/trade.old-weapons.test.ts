import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content, ModOp, StatId } from '../content/types.ts';
import { itemMods } from '../items.ts';
import { parseSaveText, readItemList, toSave } from '../save.ts';
import type { SaveData } from '../save.ts';
import { must, worldIn } from '../../test/support.ts';
import { openStation, stationAt } from './trade.ts';
import type { Station } from './trade.ts';
import type { ItemInstance, RolledAffix, TradeAction, World } from './types.ts';
import { stepWorld } from './step.ts';

type Line = readonly [StatId, ModOp, number];

interface Owned {
  readonly item: ItemInstance;
  readonly numbers: readonly Line[];
}

const shipped: Content = loadContent();
const content: Content = { ...shipped, world: { ...shipped.world, start: shipped.world.town } };
const DT: number = 1 / 60;
const ROLL: RolledAffix = { affix: 'jagged', value: 40 };
const SHARED: RolledAffix = { ...ROLL, slotVersion: 1 };
const GREATSWORD: readonly Line[] = [['damageMin', 'add', 579], ['damageMax', 'add', 965], ['critChance', 'add', 0.14], ['damagePercent', 'add', 1.98], ['maxLife', 'add', 603], ['lifeRegen', 'add', 48.2]];

function owned(uid: number, base: string, rarity: string, level: number, affixes: readonly RolledAffix[], numbers: readonly Line[]): Owned {
  return { item: { uid, base, rarity, level, affixes: [...affixes], ledger: null }, numbers };
}

const OWNED: readonly Owned[] = [
  owned(9001, 'last_light_greatsword', 'rare', 80, [SHARED], [['damageMin', 'add', 540], ['damageMax', 'add', 840], ['damageMax', 'add', 40]]),
  owned(9002, 'last_light_greatsword', 'rare', 80, [ROLL], [...GREATSWORD, ['damageMax', 'add', 40]]),
  owned(9003, 'last_light_greatsword', 'common', 80, [], GREATSWORD),
  owned(9004, 'summit_maul', 'rare', 60, [SHARED], [['damageMin', 'add', 420], ['damageMax', 'add', 660], ['damageMax', 'add', 40]]),
  owned(9005, 'iron_maul', 'rare', 60, [ROLL], [['damageMin', 'add', 148], ['damageMax', 'add', 259], ['maxLife', 'add', 204], ['damageMax', 'add', 40]]),
  owned(9006, 'thunderhead_stave', 'rare', 70, [SHARED], [['damageMin', 'add', 480], ['damageMax', 'add', 750], ['damageMax', 'add', 40]]),
  owned(9007, 'galeburst_repeater', 'rare', 80, [SHARED], [['damageMin', 'add', 540], ['damageMax', 'add', 840], ['damageMax', 'add', 40]]),
];

function linesOf(item: ItemInstance): readonly Line[] {
  return itemMods(content, item).map((mod): Line => [mod.stat, mod.op, mod.value]);
}

function atStash(): World {
  const world: World = worldIn(content, content.world.town, 41);
  world.player.level = content.player.xp.maxLevel;
  const stations: readonly (Station | null)[] = world.zone.props.map((_: unknown, index: number): Station | null => stationAt(world, index));
  const station: Station = must(stations.find((candidate): boolean => candidate?.service === 'stash'), 'stash');
  world.player.pos = { x: station.placed.x + 1, z: station.placed.z };
  world.player.path = [];
  openStation(world, station);
  return world;
}

function trade(world: World, action: TradeAction): void {
  stepWorld(world, [{ type: 'trade', action }], DT);
}

void test('a weapon a player already owns loads with every number it had', (): void => {
  const loaded: readonly (ItemInstance | null)[] = readItemList(content, JSON.parse(JSON.stringify(OWNED.map((entry): ItemInstance => entry.item))));
  for (const [index, entry] of OWNED.entries()) {
    const item: ItemInstance = must(loaded[index], entry.item.base);
    assert.deepEqual(item, entry.item);
    assert.deepEqual(linesOf(item), entry.numbers, entry.item.base);
  }
});

void test('an owned weapon keeps every number when it is stored, taken back, worn and saved', (): void => {
  for (const entry of OWNED) {
    const world: World = atStash();
    world.player.inventory[0] = entry.item;
    trade(world, { type: 'stash_at', inventoryIndex: 0, index: 7 });
    assert.deepEqual(linesOf(must(world.stash[7], 'stored')), entry.numbers);
    trade(world, { type: 'unstash_at', index: 7, inventoryIndex: 2 });
    assert.deepEqual(linesOf(must(world.player.inventory[2], 'taken back')), entry.numbers);
    stepWorld(world, [{ type: 'equip', inventoryIndex: 2 }], DT);
    assert.deepEqual(linesOf(must(world.player.equipped.weapon, 'worn')), entry.numbers);
    const saved: SaveData = must(parseSaveText(content, JSON.stringify(toSave(world))), 'save');
    assert.deepEqual(saved.equipped.weapon, entry.item);
  }
});

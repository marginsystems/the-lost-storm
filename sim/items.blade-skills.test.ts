import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, ARENA_CONTENT } from '../test/arena-support.ts';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';
import { itemMods } from './items.ts';
import { firePowers } from './powers.ts';
import { readItemList } from './save.ts';
import type { ItemInstance, World } from './world/types.ts';

const content: Content = loadContent();

const BOOTS: ItemInstance = { uid: 7001, base: 'mist_treader_boots', rarity: 'stormtouched', level: 80, affixes: [{ affix: 'stalwart', value: 180 }], ledger: null };
const BLADE: ItemInstance = { uid: 7002, base: 'squallglass_longsword', rarity: 'rare', level: 80, affixes: [{ affix: 'jagged', value: 40, slotVersion: 1 }], ledger: null };

void test('items a blade hero already owns load with the numbers and the power they had', (): void => {
  const loaded: readonly (ItemInstance | null)[] = readItemList(content, JSON.parse(JSON.stringify([BOOTS, BLADE])));
  assert.deepEqual(loaded, [BOOTS, BLADE]);
  assert.deepEqual(itemMods(content, must(loaded[1], 'blade')).map((mod) => [mod.stat, mod.op, mod.value]), [['damageMin', 'add', 540], ['damageMax', 'add', 840], ['damageMax', 'add', 40]]);
  assert.deepEqual(itemMods(content, must(loaded[0], 'boots')).map((mod) => [mod.stat, mod.op, mod.value]), [['armour', 'add', 362], ['maxLife', 'add', 289], ['moveSpeed', 'percent', 0.17], ['maxLife', 'add', 180]]);
  const power = must(content.itemBases.get('mist_treader_boots')?.power, 'power');
  assert.deepEqual(power.skillMods.map((mod): number => mod.value), [-0.15]);
  assert.deepEqual(power.triggers.map((trigger) => [trigger.on, trigger.cooldown, trigger.effect.type]), [['use', 1, 'cast']]);
});

function leftByRoll(wielding: string, allocated: readonly string[]): readonly [string, number] {
  const world: World = arena(1, ARENA_CONTENT);
  world.player.equipped.feet = BOOTS;
  world.player.wielding = wielding;
  world.player.allocated = [...allocated];
  firePowers(world, world.player, { on: 'use', skill: must(ARENA_CONTENT.skills.get('dodge_roll'), 'dodge_roll'), target: null, at: world.player.pos });
  const left = must(world.echoes[0], 'cast').skill;
  return [left.form, Math.round(left.damage.weaponPercent * 1000) / 1000];
}

void test('the whirlpool and the breaker old Mist-Treader Boots leave hit as hard as they always did', (): void => {
  assert.deepEqual(leftByRoll('blade', []), ['downdraught', 1.125]);
  assert.deepEqual(leftByRoll('crossbow', []), ['downdraught', 0.9]);
  assert.deepEqual(leftByRoll('blade', ['updraught']), ['downdraught_updraught', 1]);
});

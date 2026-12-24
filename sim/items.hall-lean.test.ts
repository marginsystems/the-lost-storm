import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content, ItemSlot } from './content/types.ts';
import { rollItem, slotOf } from './items.ts';
import { createRng } from './rng.ts';
import type { Rng } from './rng.ts';

const content: Content = loadContent();
const plain: Content = { ...content, leaning: false };

const FIRST_LEVELS = { zone: 'hall_of_time', dropsPerLevel: [{ level: 2, drops: 3 }, { level: 3, drops: 4 }, { level: 4, drops: 5 }, { level: 5, drops: 5 }], heroes: 400, small: ['head', 'hands', 'feet', 'charm'], dressed: 0.6, lift: 1.5, weapons: 0.18 } as const;

function slotsFound(from: Content, seed: number): (ItemSlot | null)[] {
  const rng: Rng = createRng(seed);
  return FIRST_LEVELS.dropsPerLevel.flatMap(({ level, drops }): (ItemSlot | null)[] => Array.from({ length: drops }, (_: unknown, uid: number): ItemSlot | null => slotOf(from, must(rollItem(from, rng, uid, level, { base: null, rarity: null, floor: null, zone: FIRST_LEVELS.zone }), 'a drop'))));
}

function heroes(from: Content): (ItemSlot | null)[][] {
  return Array.from({ length: FIRST_LEVELS.heroes }, (_: unknown, index: number): (ItemSlot | null)[] => slotsFound(from, index + 1));
}

function dressedShare(found: readonly (readonly (ItemSlot | null)[])[]): number {
  return found.filter((slots): boolean => FIRST_LEVELS.small.every((slot: ItemSlot): boolean => slots.includes(slot))).length / found.length;
}

const HALL: readonly (readonly (ItemSlot | null)[])[] = heroes(content);

void test('most new heroes find a hood, gloves, boots and a charm in the Hall by the end of level five', (): void => {
  const share: number = dressedShare(HALL);
  assert.ok(share >= FIRST_LEVELS.dressed, `${(share * 100).toFixed(0)}% of heroes`);
  assert.ok(share >= dressedShare(heroes(plain)) * FIRST_LEVELS.lift, 'the lean of the Hall makes the difference');
});

void test('the Hall still drops weapons often enough to better the first one', (): void => {
  const drops: readonly (ItemSlot | null)[] = HALL.flat();
  const weapons: number = drops.filter((slot: ItemSlot | null): boolean => slot === 'weapon').length / drops.length;
  assert.ok(weapons >= FIRST_LEVELS.weapons, `${(weapons * 100).toFixed(0)}% of drops`);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditGear } from '../../sim/audit/audit.ts';
import type { FullPlan } from '../../sim/audit/audit.ts';
import type { Swap } from '../../sim/audit/owned.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { generateItem, itemName } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import { toSave } from '../../sim/save.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import { createPointedItems } from '../hud/pointed-items.ts';
import type { PointedItems } from '../hud/pointed-items.ts';
import type { LinePart } from './line-parts.ts';
import { createWayfarerItems } from './wayfarer-items.ts';
import type { WayfarerItems } from './wayfarer-items.ts';

const content: Content = loadContent();

interface Rig {
  readonly items: WayfarerItems;
  readonly pointed: PointedItems;
  readonly world: World;
}

type ItemPart = Extract<LinePart, { readonly kind: 'item' }>;

function rig(): Rig {
  const world: World = createWorld(content, { seed: 1, save: null });
  world.player.level = 80;
  const pointed: PointedItems = createPointedItems();
  const items: WayfarerItems = createWayfarerItems({ content, world: (): World => world, me: (): string => 'Wren', pointed, muted: (): boolean => false, show: (): void => undefined, find: (): boolean => true, showPlaces: (): void => undefined });
  return { items, pointed, world };
}

function item(uid: number, base: string, level: number, affixes: ItemInstance['affixes'] = []): ItemInstance {
  return { uid, base, rarity: 'rare', level, affixes, ledger: null };
}

function linksIn(items: WayfarerItems, text: string): readonly ItemPart[] {
  const line: ChatLine = { id: 1, from: null, name: 'Wayfarer', text, at: '2026-12-23T00:00:00.000Z', own: false, resident: true };
  return (items.hooks.named(line, true) ?? []).filter((part: LinePart): part is ItemPart => part.kind === 'item');
}

void test('the wheel he sends the player to hunt is never the one the player owns, of his level or of another', (): void => {
  for (const level of [80, 61]) {
    const { items, world } = rig();
    const wheel: ItemInstance = must(generateItem(content, createRng(9), 9001, level, 'the_unbroken_wheel', 'stormtouched'), 'wheel');
    world.player.inventory[0] = wheel;
    assert.equal(itemName(content, wheel), 'The Unbroken Wheel');
    assert.deepEqual(linksIn(items, 'Then hunt an 80 Unbroken Wheel with Deadly, Ruinous and Serrated: about 13% more damage.'), []);
    assert.equal(linksIn(items, 'Wear the Unbroken Wheel.')[0]?.item, wheel);
  }
});

void test('of several copies a click and the wear list light the one his audit picks and no other', (): void => {
  const { items, pointed, world } = rig();
  const copies: readonly ItemInstance[] = Array.from({ length: 6 }, (_: unknown, index: number): ItemInstance => must(generateItem(content, createRng(40 + index), 9001 + index, 70 + index, 'the_unbroken_wheel', 'stormtouched'), 'wheel'));
  world.player.inventory.splice(0, 3, ...copies.slice(0, 3));
  world.stash.splice(0, 3, ...copies.slice(3));
  const [balanced]: readonly FullPlan[] = auditGear(content, toSave(world)).plans;
  const picked: number = must(balanced?.swaps.find((swap: Swap): boolean => swap.item.base === 'the_unbroken_wheel'), 'a swap').item.uid;
  items.hear({ type: 'thinking', name: 'Wayfarer', on: true });
  const [link]: readonly ItemPart[] = linksIn(items, 'Wear the Unbroken Wheel.');
  assert.equal(link?.item.uid, picked);
  assert.equal(link.unsure, true);
  items.hear({ type: 'thinking', name: 'Wayfarer', on: false, wear: ['The Unbroken Wheel'] });
  assert.deepEqual(copies.filter((copy: ItemInstance): boolean => pointed.has(copy.uid)).map((copy: ItemInstance): number => copy.uid), [picked]);
});

void test('a level he gives settles which copy it is, so the link needs no level of its own', (): void => {
  const { items, pointed, world } = rig();
  world.stash[0] = item(9001, 'hood', 60);
  world.stash[1] = item(9002, 'hood', 75);
  const name: string = itemName(content, item(1, 'hood', 1));
  const [link]: readonly ItemPart[] = linksIn(items, `Wear the ${name} (item level 60).`);
  assert.deepEqual([link?.item.uid, link?.unsure], [9001, false]);
  items.hear({ type: 'thinking', name: 'Wayfarer', on: false, wear: [`${name} (item level 60)`] });
  assert.deepEqual([pointed.has(9001), pointed.has(9002)], [true, false]);
});

void test('the wear list never lights a copy the player already has on', (): void => {
  const { items, pointed, world } = rig();
  world.player.equipped.head = item(9001, 'hood', 75);
  world.player.inventory[0] = item(9002, 'hood', 75);
  items.hear({ type: 'thinking', name: 'Wayfarer', on: false, wear: [`${itemName(content, item(1, 'hood', 1))} (item level 75)`] });
  assert.deepEqual([pointed.has(9001), pointed.has(9002)], [false, true]);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { generateItem, itemName, sourceItemName } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import { must } from '../../test/support.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import { createPointedItems } from '../hud/pointed-items.ts';
import type { PointedItems } from '../hud/pointed-items.ts';
import { createWayfarerItems } from './wayfarer-items.ts';
import type { WayfarerItems } from './wayfarer-items.ts';
import type { LinePart } from './line-parts.ts';

const content: Content = loadContent();

interface Rig {
  readonly items: WayfarerItems;
  readonly pointed: PointedItems;
  readonly stashed: ItemInstance;
  readonly world: World;
  readonly muted: Set<string>;
}

function rig(): Rig {
  const world: World = createWorld(content, { seed: 1, save: null });
  const stashed: ItemInstance = must(generateItem(content, createRng(5), 9001, 20, 'stormsteel_sword', 'rare'), 'item');
  world.stash[3] = stashed;
  const pointed: PointedItems = createPointedItems();
  const muted: Set<string> = new Set<string>();
  const items: WayfarerItems = createWayfarerItems({ content, world: (): World => world, me: (): string => 'Wren', pointed, muted: (name: string): boolean => muted.has(name), show: (): void => undefined, find: (): boolean => false, showPlaces: (): void => undefined });
  return { items, pointed, stashed, world, muted };
}

function line(text: string, more: Partial<ChatLine> = {}): ChatLine {
  return { id: 1, from: null, name: 'Wayfarer', text, at: '2026-12-23T00:00:00.000Z', own: false, resident: true, ...more };
}

void test('what he says to wear glows, and the next question lets it go', (): void => {
  const { items, pointed, stashed } = rig();
  items.hear({ type: 'thinking', name: 'Wayfarer', on: true });
  items.hear({ type: 'whisper', dir: 'from', with: 'Wayfarer', line: line(`Leave the ${itemName(content, stashed)}.`) });
  assert.equal(pointed.has(stashed.uid), false);
  items.hear({ type: 'thinking', name: 'Wayfarer', on: false, wear: ['Nobody Owns This', `${itemName(content, stashed)} (item level ${String(stashed.level)})`] });
  assert.equal(pointed.has(stashed.uid), true);
  items.hear({ type: 'thinking', name: 'Wayfarer', on: true });
  assert.equal(pointed.has(stashed.uid), false);
});

void test('of two items with one name only the one of the level he gives glows', (): void => {
  const { items, pointed, stashed, world } = rig();
  const twin: ItemInstance = { ...stashed, uid: 9002, level: 80 };
  world.stash[4] = twin;
  items.hear({ type: 'thinking', name: 'Wayfarer', on: false, wear: [`${itemName(content, twin)} (item level 80)`] });
  assert.equal(pointed.has(twin.uid), true);
  assert.equal(pointed.has(stashed.uid), false);
});

void test('nothing glows for a player who muted him', (): void => {
  const { items, pointed, stashed, muted } = rig();
  const wear: readonly string[] = [itemName(content, stashed)];
  items.hear({ type: 'thinking', name: 'Wayfarer', on: false, wear });
  muted.add('Wayfarer');
  items.hear({ type: 'thinking', name: 'Wayfarer', on: false, wear });
  assert.equal(pointed.has(stashed.uid), false);
});

void test('only his own lines to this player get links, never those of others or to others', (): void => {
  const { items, stashed } = rig();
  const text: string = `Wear the ${itemName(content, stashed)}.`;
  const linked = (said: ChatLine, whispered: boolean): boolean => items.hooks.named(said, whispered)?.some((part: LinePart): boolean => part.kind === 'item' && part.item === stashed) ?? false;
  assert.equal(linked(line(text, { to: 'Bo' }), false), false);
  assert.equal(linked(line(text), false), false);
  assert.equal(linked({ id: 2, from: null, name: 'Bo', text, at: '2026-12-23T00:00:00.000Z', own: false }, true), false);
  assert.equal(linked(line(text, { to: 'wren' }), false), true);
  assert.equal(linked(line(text), true), true);
});

void test('the source name is put together from the source words of its parts', (): void => {
  const { stashed } = rig();
  assert.equal(sourceItemName(content, stashed, (_: string, shown: string): string => shown), itemName(content, stashed));
  assert.ok(sourceItemName(content, stashed, (path: string): string => path).endsWith('items/bases/stormsteel_sword/name'));
});

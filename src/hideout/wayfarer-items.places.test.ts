import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditGear } from '../../sim/audit/audit.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillTreeNodeDef } from '../../sim/content/types.ts';
import { itemName } from '../../sim/items.ts';
import { toSave } from '../../sim/save.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import { createPointedItems } from '../hud/pointed-items.ts';
import type { PlaceAdvice } from '../hud/tree-search.ts';
import type { LinePart } from './line-parts.ts';
import { createWayfarerItems } from './wayfarer-items.ts';
import type { WayfarerItems } from './wayfarer-items.ts';

const content: Content = loadContent();

interface Rig {
  readonly items: WayfarerItems;
  readonly world: World;
  readonly shown: PlaceAdvice[];
}

function rig(): Rig {
  const world: World = createWorld(content, { seed: 1, save: null });
  world.player.level = 40;
  world.player.allocated.push('storm_storm_bolt', 'stormcallers_focus');
  world.player.skillPoints = 6;
  const shown: PlaceAdvice[] = [];
  const items: WayfarerItems = createWayfarerItems({ content, world: (): World => world, me: (): string => 'Wren', pointed: createPointedItems(), muted: (): boolean => false, show: (): void => undefined, find: (): boolean => false, showPlaces: (advice: PlaceAdvice): void => void shown.push(advice) });
  return { items, world, shown };
}

function line(text: string, more: Partial<ChatLine> = {}): ChatLine {
  return { id: 1, from: null, name: 'Wayfarer', text, at: '2026-12-23T00:00:00.000Z', own: false, resident: true, ...more };
}

function placesIn(parts: readonly LinePart[] | null): readonly string[] {
  return (parts ?? []).flatMap((part: LinePart): string[] => (part.kind === 'place' ? [part.place] : []));
}

void test('the places he names after a question are the very ones the audit of this hero picks', (): void => {
  const { items, world } = rig();
  const picks: readonly SkillTreeNodeDef[] = auditGear(content, toSave(world)).points.places;
  assert.ok(picks.length > 1);
  items.hear({ type: 'thinking', name: 'Wayfarer', on: true });
  items.frame();
  const said: string = `Spend them on ${picks.map((node: SkillTreeNodeDef): string => node.name).join(', ')}.`;
  assert.deepEqual(placesIn(items.hooks.named(line(said), true)), picks.map((node: SkillTreeNodeDef): string => node.id));
});

void test('a line keeps its places when it is drawn again after they are taken', (): void => {
  const { items, world } = rig();
  const said: ChatLine = line('Take Far Crossing.');
  const first: readonly string[] = placesIn(items.hooks.named(said, true));
  assert.equal(first.length, 1);
  world.player.allocated.push(...first);
  assert.deepEqual(placesIn(items.hooks.named(said, true)), first);
  assert.notDeepEqual(placesIn(items.hooks.named(line('Take Far Crossing.'), true)), first);
});

void test('a line drawn again after its item is sold loses the item and keeps the places', (): void => {
  const { items, world } = rig();
  const item: ItemInstance = { uid: 9001, base: 'hood', rarity: 'common', level: 5, affixes: [], ledger: null };
  world.player.inventory[0] = item;
  const said: ChatLine = line(`Wear the ${itemName(content, item)}, then take Far Crossing.`);
  const kinds = (): readonly string[] => (items.hooks.named(said, true) ?? []).filter((part: LinePart): boolean => part.kind !== 'text').map((part: LinePart): string => part.kind);
  assert.deepEqual(kinds(), ['item', 'place']);
  world.player.inventory[0] = null;
  assert.deepEqual(kinds(), ['place']);
});

void test('only his own lines to this player name places', (): void => {
  const { items } = rig();
  const text: string = 'Take Far Crossing.';
  assert.deepEqual(placesIn(items.hooks.named(line(text, { to: 'Bo' }), false)), []);
  assert.deepEqual(placesIn(items.hooks.named(line(text), false)), []);
  assert.deepEqual(placesIn(items.hooks.named({ id: 2, from: null, name: 'Bo', text, at: '2026-12-23T00:00:00.000Z', own: false }, true)), []);
  assert.equal(placesIn(items.hooks.named(line(text, { to: 'wren' }), false)).length, 1);
});

void test('a place link wears the colour of its path', (): void => {
  const { items } = rig();
  assert.match(items.hooks.placeColor('storm_blade_far'), /^#/);
  assert.equal(items.hooks.placeColor('nowhere'), '');
});

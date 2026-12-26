import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { GroundItem, ItemInstance } from '../../sim/world/types.ts';
import type { RankedBox } from './label-stack.ts';
import { LOOT_LABELS, createLootLayout, labelLift } from './loot-labels.ts';

const content: Content = loadContent();
const { labelLift: lit, plainLift: plain, findLift: find, itemLift: item }: Readonly<Record<'labelLift' | 'plainLift' | 'findLift' | 'itemLift', number>> = LOOT_LABELS;

function drop(rarity: string, story: string | null): GroundItem {
  const made: ItemInstance = { uid: 1, base: 'rusted_blade', rarity, level: 1, affixes: [], ledger: null };
  return { id: 1, pos: { x: 0, z: 0 }, from: { x: 0, z: 0 }, content: { kind: 'item', item: made }, age: 0, kept: false, find: story };
}

void test('the name of a plain drop hangs close over it, a lit one leaves room for its light', (): void => {
  assert.equal(labelLift(content, drop('common', null)), plain);
  assert.equal(labelLift(content, drop('magic', null)), lit);
  assert.equal(labelLift(content, drop('rare', null)), lit);
  assert.ok(plain < lit && plain > item);
});

void test('a story find keeps its own height whatever its rarity', (): void => {
  assert.equal(labelLift(content, drop('common', 'any')), find);
});

void test('a stationary loot pile reuses its layout until camera, tags, pickup, filter or HUD change it', (): void => {
  const arrange = createLootLayout();
  const boxes: RankedBox[] = Array.from({ length: 6 }, (_: unknown, id: number): RankedBox => ({ id, rank: 2, x: 340, y: 340, width: 110, height: 23 }));
  const view = { width: 900, height: 600 };
  const hud = { left: 20, right: 100, top: 60, bottom: 90 };
  const first = arrange(boxes, boxes, view, [hud]);
  assert.equal(first.folding.folded.size, boxes.length - LOOT_LABELS.pileKeep);
  assert.equal(arrange(boxes.map((box: RankedBox): RankedBox => ({ ...box })), boxes, view, [{ ...hud }]), first);
  const open = arrange(boxes, [], view, [hud]);
  assert.equal(open.spots.size, boxes.length);
  boxes.pop();
  const fewer = arrange(boxes, [], view, [hud]);
  assert.equal(fewer.spots.size, boxes.length);
  view.width = 640;
  const resized = arrange(boxes, [], view, [hud]);
  assert.notEqual(resized, fewer);
  hud.right = 360;
  const blocked = arrange(boxes, [], view, [hud]);
  assert.notEqual(blocked, resized);
  boxes[0] = { id: 0, rank: 2, x: 341, y: 340, width: 110, height: 23 };
  const moved = arrange(boxes, [], view, [hud]);
  assert.notEqual(moved, blocked);
  boxes[0] = { id: 0, rank: 3, x: 341, y: 340, width: 125, height: 23 };
  assert.notEqual(arrange(boxes, [], view, [hud]), moved);
});

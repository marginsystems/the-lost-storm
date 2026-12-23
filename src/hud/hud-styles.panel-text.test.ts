import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

interface SmallText {
  readonly selector: string;
  readonly size: number;
}

const SHEETS: readonly string[] = ['auction', 'bag', 'bag-drag', 'bag-full', 'chart-places', 'gear-focus', 'item-card', 'panels', 'player-trade', 'stash-tools', 'trade', 'trade-motion', 'tree', 'tree-capstone', 'tree-card', 'tree-share', 'tree-specialty'];
const SMALLEST: number = 12;
const SIZE: RegExp = /font(?:-size)?:[^;]*?([\d.]+)px/;

function sheetOf(name: string): string {
  return readFileSync(new URL(`./${name}.css`, import.meta.url), 'utf8');
}

function smallTextIn(sheet: string): readonly SmallText[] {
  return sheetOf(sheet)
    .split('}')
    .map((rule: string): SmallText => ({ selector: (rule.split('{').at(-2) ?? '').trim(), size: Number(SIZE.exec(rule.split('{').at(-1) ?? '')?.[1] ?? SMALLEST) }))
    .filter((text: SmallText): boolean => text.size > 0 && text.size < SMALLEST);
}

void test('no words of the bag, the desks and the skill tree are drawn smaller than 12 px', (): void => {
  for (const sheet of SHEETS) assert.deepEqual(smallTextIn(sheet), [], sheet);
});

void test('no part of the bag, the desks and the skill tree is shaped like a pill', (): void => {
  for (const sheet of SHEETS) assert.doesNotMatch(sheetOf(sheet), /border-radius:\s*\d{3,}px/, sheet);
});

void test('the phone item card closes with its bag, never visible by itself', (): void => {
  const bag: string = sheetOf('bag');
  const from: number = bag.indexOf('body.touch .bag-sheet.open {');
  assert.ok(from >= 0);
  assert.ok(bag.slice(from, bag.indexOf('}', from)).includes('visibility: inherit'));
});

void test('the death screen follows the height a phone browser leaves free', (): void => {
  assert.doesNotMatch(sheetOf('death'), /\d(?:\.\d+)?vh\b/);
});

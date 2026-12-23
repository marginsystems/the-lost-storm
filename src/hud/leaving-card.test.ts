import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LEAVING_CARD, seenShare } from './leaving-card.ts';

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

void test('a card leaves from as much of it as can be seen, so a half-shown one never flashes up', (): void => {
  assert.equal(seenShare(['1', '1']), 1);
  assert.equal(seenShare(['1', '0.5', '0.5']), 0.25);
  assert.equal(seenShare(['0', '1']), 0);
  assert.equal(seenShare(['', '0.5']), 0.5);
});

void test('the card that leaves fades from there and does not play its own arrival again', (): void => {
  const css: string = read('./item-card.css');
  assert.ok(css.includes(`opacity: var(${LEAVING_CARD.seen}, 1);`));
  assert.ok(css.includes(':is(.hud-tooltip.past, .bag-sheet-past) .tip {\n  animation: none;'));
});

void test('the tooltip and the phone card both hand the old card over', (): void => {
  for (const file of ['./tooltip.ts', './bag-sheet.ts']) assert.ok(read(file).includes('leaveCard('), file);
});

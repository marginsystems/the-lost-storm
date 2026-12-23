import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BAG_SHEET, createSheetPause } from './bag-sheet.ts';
import type { SheetPause } from './bag-sheet.ts';

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');
const bag: string = read('./bag.css');
const motion: string = read('./trade-motion.css');

function block(css: string, selector: string): string {
  const start: number = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, selector);
  return css.slice(start, css.indexOf('}', start));
}

void test('from one item to the next the card grows from its old height to its new one while the old words fade', (): void => {
  const fits: string = motion.slice(motion.indexOf('@keyframes sheet-fits {'), motion.indexOf('@keyframes sheet-turned {'));
  assert.ok(fits.includes(`height: var(${BAG_SHEET.from});`));
  assert.ok(fits.includes(`height: var(${BAG_SHEET.to});`));
  assert.ok(block(motion, `.bag-sheet > .bag-sheet-body.${BAG_SHEET.turned}`).includes('animation: sheet-fits'));
  const past: string = block(motion, `.${BAG_SHEET.past}`);
  assert.ok(past.includes('opacity: 0;'));
  assert.ok(past.includes('animation: card-past'));
});

void test('a button the next item has no use for closes up, gap included', (): void => {
  const gap: string | undefined = /gap: ([^;]+);/.exec(block(bag, '.bag-sheet-actions'))?.[1];
  assert.ok(gap !== undefined);
  assert.ok(block(bag, `.bag-sheet-actions > .bag-sheet-main.${BAG_SHEET.away}`).includes(`margin-right: -${gap};`));
  assert.ok(block(bag, `.bag-sheet-actions > .bag-sheet-other.${BAG_SHEET.away}`).includes(`margin-left: -${gap};`));
  assert.ok(block(bag, '.bag-sheet-actions > button').includes('flex-grow var(--spring-smooth-ms)'));
});

void test('the second tap of a double tap on Identify does not reach the Equip that takes its place', (): void => {
  const pause: SheetPause = createSheetPause();
  assert.equal(pause.over(1000), true);
  pause.start(1000);
  assert.equal(pause.over(1250), false);
  assert.equal(pause.over(1000 + BAG_SHEET.settleMs), true);
});

void test('a card that opens for the first time has its buttons in place already', (): void => {
  assert.ok(block(bag, `.bag-sheet-actions.${BAG_SHEET.still} > button`).includes('transition: none;'));
});

void test('an item that was just identified lights its card in the colour of its rarity, and the light leaves by itself', (): void => {
  assert.ok(block(motion, '.bag-sheet::before').includes(`var(${BAG_SHEET.light}`));
  assert.ok(block(motion, '.bag-sheet::before').includes('opacity: 0;'));
  assert.ok(block(motion, `.bag-sheet.${BAG_SHEET.lit}::before`).includes('animation: sheet-lit'));
});

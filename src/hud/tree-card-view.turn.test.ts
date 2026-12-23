import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CARD_TURN, settledHeight } from './tree-card-view.ts';

const css: string = readFileSync(new URL('./tree-card.css', import.meta.url), 'utf8');

void test('a skill tree card that is still growing is placed by the height it will have', (): void => {
  assert.equal(settledHeight(180, 150, null), 180);
  assert.equal(settledHeight(180, 150, 210), 240);
  assert.equal(settledHeight(240, 210, 210), 240);
});

void test('the old words fade out over the new ones while the card grows between its two heights', (): void => {
  assert.ok(css.includes(`.chart-card-body.${CARD_TURN.fits} {`));
  assert.ok(css.includes(`height: var(${CARD_TURN.from});`));
  assert.ok(css.includes(`height: var(${CARD_TURN.to});`));
  assert.ok(css.includes(`.${CARD_TURN.past} {`));
  assert.match(css, /\.chart-card-past > \.chart-card-inner \{\s*animation: none;/);
});

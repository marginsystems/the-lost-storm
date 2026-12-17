import assert from 'node:assert/strict';
import test from 'node:test';
import { HUD_FIT, hudFit, labelledRow } from './hud-fit.ts';

void test('with no names the menu is as wide as its keys alone', (): void => {
  assert.equal(labelledRow([]), HUD_FIT.menuKeys);
});

void test('each name widens the menu by its width and a gap, capped', (): void => {
  assert.equal(labelledRow([70, 74, 72, 30]), HUD_FIT.menuKeys + 70 + 74 + 72 + 30 + HUD_FIT.nameGap * 4);
  assert.equal(labelledRow([400]), HUD_FIT.menuKeys + HUD_FIT.nameCap + HUD_FIT.nameGap);
});

void test('a wider labelled menu falls back to keys sooner', (): void => {
  assert.equal(hudFit(1100, 900).labels, 'names');
  assert.equal(hudFit(1100, 900, undefined, 900).labels, 'keys');
});

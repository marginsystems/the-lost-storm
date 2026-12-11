import assert from 'node:assert/strict';
import test from 'node:test';
import { HUD_FIT, hudFit, labelledRow } from './hud-fit.ts';

void test('names that fit the English row keep the English row width', (): void => {
  assert.equal(labelledRow([70, 74, 72, 30]), HUD_FIT.rowLabelled);
  assert.equal(labelledRow([]), HUD_FIT.rowLabelled);
});

void test('longer names widen the labelled row, each capped', (): void => {
  const wide: number = labelledRow([110, 150, 400, 60]);
  assert.equal(wide, HUD_FIT.rowLabelled + (150 - HUD_FIT.nameFits) + (HUD_FIT.nameCap - HUD_FIT.nameFits));
  assert.ok(wide > HUD_FIT.rowLabelled);
});

void test('a wider labelled row falls back to keys sooner', (): void => {
  assert.equal(hudFit(1400, 900).labels, 'names');
  assert.equal(hudFit(1400, 900, undefined, HUD_FIT.rowLabelled + 300).labels, 'keys');
});

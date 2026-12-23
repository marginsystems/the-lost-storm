import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HudFit } from './hud-fit.ts';
import { HUD_FIT, hudFit } from './hud-fit.ts';

void test('a wide window leaves both bottom corners free, so the chat and the emotes stand on the floor', (): void => {
  for (const width of [1720, 1920, 2560]) assert.equal(hudFit(width, 1000).corner, HUD_FIT.cornerWidest, `${width}`);
});

void test('a chat in the corner never reaches the cluster, whatever the width', (): void => {
  for (let width = 700; width <= 2600; width += 20) {
    const fit: HudFit = hudFit(width, 900);
    if (fit.corner === null) continue;
    assert.ok(fit.corner >= HUD_FIT.cornerNarrowest, `${width}`);
    assert.ok(HUD_FIT.cornerInset + fit.corner + HUD_FIT.cornerAir <= (width - fit.bandWidth) / 2, `${width}`);
  }
});

void test('a small laptop has no free corner, so both keep their place above the cluster', (): void => {
  assert.equal(hudFit(1280, 720).corner, null);
  assert.equal(hudFit(950, 1050).corner, null);
});

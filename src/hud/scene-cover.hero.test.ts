import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { INITIAL_OVERLAYS, stepOverlays } from './overlay-core.ts';
import type { OverlayEvent, OverlayState } from './overlay-core.ts';
import { heroHidden } from './scene-cover.ts';

const OPEN_BAG: readonly OverlayEvent[] = [{ type: 'toggle', id: 'inventory' }, { type: 'settled', id: 'inventory' }];

function after(narrow: boolean, events: readonly OverlayEvent[]): OverlayState {
  let state: OverlayState = INITIAL_OVERLAYS;
  const all: readonly OverlayEvent[] = [{ type: 'present' }, { type: 'layout', narrow }, ...events];
  for (const event of all) state = stepOverlays(state, event).state;
  return state;
}

void test('beside an open bag on a wide screen the hero is in view', (): void => {
  assert.equal(heroHidden(after(false, OPEN_BAG)), false);
});

void test('a bag that fills the phone hides the hero until it has gone', (): void => {
  assert.equal(heroHidden(after(true, [])), false);
  assert.equal(heroHidden(after(true, OPEN_BAG)), true);
  const closing: OverlayState = after(true, [...OPEN_BAG, { type: 'toggle', id: 'inventory' }]);
  assert.equal(closing.phase.inventory, 'closing');
  assert.equal(heroHidden(closing), true);
  assert.equal(heroHidden(stepOverlays(closing, { type: 'settled', id: 'inventory' }).state), false);
});

void test('the light on new gear waits while the hero is hidden', (): void => {
  const frame: string = readFileSync(new URL('../play-frame.ts', import.meta.url), 'utf8');
  assert.ok(frame.includes('hud.hidesHero() ? null : scene.effects.showWorn('));
});

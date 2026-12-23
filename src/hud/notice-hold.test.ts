import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTICE_HOLD, noticesHeld, readEnough } from './notice-hold.ts';
import { INITIAL_OVERLAYS } from './overlay-core.ts';
import type { OverlayPhase, OverlayState } from './overlay-core.ts';
import type { OverlayId } from './overlay-table.ts';

function during(id: OverlayId, phase: OverlayPhase, narrow: boolean): OverlayState {
  return { ...INITIAL_OVERLAYS, narrow, phase: { ...INITIAL_OVERLAYS.phase, [id]: phase } };
}

void test('announcements wait behind every panel that covers the world, from its first frame until it has gone', (): void => {
  assert.equal(noticesHeld(INITIAL_OVERLAYS), false);
  for (const id of ['pause', 'chart', 'map', 'ladder', 'reader', 'death'] as const) {
    for (const phase of ['opening', 'open', 'closing'] as const) assert.equal(noticesHeld(during(id, phase, false)), true, `${id} ${phase}`);
    assert.equal(noticesHeld(during(id, 'closed', false)), false, id);
  }
});

void test('a side panel leaves the middle of a wide screen free, and covers a phone', (): void => {
  for (const id of ['character', 'inventory', 'trade', 'social'] as const) {
    assert.equal(noticesHeld(during(id, 'open', false)), false, id);
    assert.equal(noticesHeld(during(id, 'open', true)), true, id);
  }
});

void test('the card that ends an act leaves its own announcement alone', (): void => {
  assert.equal(noticesHeld(during('endcard', 'open', false)), false);
});

void test('an announcement cut off before it could be read comes back, and one that was read does not', (): void => {
  const read: number = NOTICE_HOLD.readMs;
  assert.equal(readEnough(read - 1), false);
  assert.equal(readEnough(read), true);
});

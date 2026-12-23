import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FRAME_GATE, sparesFrame } from './frame-gate.ts';

const DRAWN = { draw: true } as const;
const UNDRAWN = { draw: false } as const;

void test('a frame in play is never spared, so nothing is drawn for the first time in a fight', (): void => {
  assert.equal(sparesFrame(DRAWN, { blocking: false, building: false }, 0), false);
});

void test('every frame that builds the next zone behind the cover is spared, though the scene itself is not drawn yet', (): void => {
  assert.equal(sparesFrame(UNDRAWN, { blocking: true, building: true }, 0), true);
});

void test('a zone being built spares nothing while the graphics card is behind', (): void => {
  assert.equal(sparesFrame(UNDRAWN, { blocking: true, building: true }, FRAME_GATE.queuedUnderVeil), false);
});

void test('while the cover fades in the player still sees the picture, so no frame is spared', (): void => {
  assert.equal(sparesFrame(UNDRAWN, { blocking: true, building: false }, 0), false);
});

void test('the frames that settle the new zone under the cover are spared when the scene may draw', (): void => {
  assert.equal(sparesFrame(DRAWN, { blocking: true, building: false }, 0), true);
});

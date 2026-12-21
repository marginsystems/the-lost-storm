import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ShorePlace } from './shore-place.ts';
import { placeToDraw, samePlace, SHORE_PLACE } from './shore-place.ts';

const HERE: ShorePlace = { at: { x: 4, z: 9 }, facing: { x: 1, z: 0 } };
const ELSEWHERE: ShorePlace = { at: { x: -30, z: 9 }, facing: { x: -1, z: 0 } };

void test('a shore that has moved or gone is drawn where it stood until it has faded, then the new one takes over', (): void => {
  assert.equal(placeToDraw(HERE, ELSEWHERE, 1), HERE);
  assert.equal(placeToDraw(HERE, null, 0.5), HERE);
  assert.equal(placeToDraw(HERE, ELSEWHERE, SHORE_PLACE.gone), ELSEWHERE);
  assert.equal(placeToDraw(HERE, null, 0), null);
});

void test('a new shore is drawn at once where it belongs, and one that has not moved stays put', (): void => {
  assert.equal(placeToDraw(null, HERE, 0), HERE);
  assert.ok(samePlace(HERE, { at: { x: 4.2, z: 9 }, facing: HERE.facing }));
  assert.equal(samePlace(HERE, null), false);
  assert.ok(samePlace(null, null));
});

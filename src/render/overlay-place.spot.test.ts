import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Placed } from './overlay-place.ts';
import { place, placedAt } from './overlay-place.ts';

void test('a placed name remembers where it stands, so nobody has to ask the page', (): void => {
  const name: Placed = { style: { transform: '' } };
  assert.equal(placedAt(name), null);
  place(name, { x: 10.126, y: 20 });
  assert.equal(name.style.transform, 'translate3d(10.13px, 20.00px, 0)');
  assert.deepEqual(placedAt(name), { x: 10.126, y: 20 });
  place(name, { x: 30, y: 40 });
  assert.deepEqual(placedAt(name), { x: 30, y: 40 });
});

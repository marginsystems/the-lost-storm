import assert from 'node:assert/strict';
import { test } from 'node:test';
import { affinityLine } from './boss-bar.ts';

void test('the boss plate names the element it resists and the one it is weak to', (): void => {
  assert.equal(affinityLine({ resists: 'storm', resist: 0.3, weakTo: 'fire', weakness: 0.3 }), 'Resists storm · Weak to fire');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardNode, CLOSED_CARD, stepCard, type CardState } from './tree-card.ts';

void test('small pointer movements within a node or empty space reuse the current hover', (): void => {
  const open: CardState = stepCard(CLOSED_CARD, { type: 'open' });
  const first: CardState = stepCard(open, { type: 'point', node: 'storm_lance' });
  assert.equal(stepCard(first, { type: 'point', node: 'storm_lance' }), first);
  const next: CardState = stepCard(first, { type: 'point', node: 'storm_1' });
  assert.equal(cardNode(next), 'storm_1');
  const left: CardState = stepCard(next, { type: 'point', node: null });
  assert.equal(cardNode(left), null);
  assert.equal(stepCard(left, { type: 'point', node: null }), left);
});

void test('a pointer entering empty space still clears a pin with no current hover', (): void => {
  const open: CardState = stepCard(CLOSED_CARD, { type: 'open' });
  const pinned: CardState = stepCard(open, { type: 'pin', node: 'storm_lance' });
  assert.equal(cardNode(stepCard(pinned, { type: 'settle', node: null })), 'storm_lance');
  assert.equal(cardNode(stepCard(pinned, { type: 'point', node: null })), null);
});

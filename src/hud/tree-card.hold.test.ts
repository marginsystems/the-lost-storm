import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardNode, CLOSED_CARD, stepCard } from './tree-card.ts';
import type { CardEvent, CardState } from './tree-card.ts';

function run(events: readonly CardEvent[], from: CardState = CLOSED_CARD): CardState {
  return events.reduce((state: CardState, event: CardEvent): CardState => stepCard(state, event), from);
}

const FOUND: CardState = run([{ type: 'open' }, { type: 'hold', node: 'far' }]);

void test('a card the finder opened stays while the pointer crosses empty ground', (): void => {
  const moved: CardState = run([{ type: 'settle', node: null }, { type: 'point', node: null }], FOUND);
  assert.equal(cardNode(moved), 'far');
  assert.equal(stepCard(moved, { type: 'point', node: null }), moved);
});

void test('a place that ends up under a still pointer does not take the card of the place it moved to', (): void => {
  assert.equal(cardNode(run([{ type: 'settle', node: 'other' }], FOUND)), 'far');
});

void test('pointing at another place shows that place, and leaving it comes back to the one found', (): void => {
  const pointed: CardState = run([{ type: 'point', node: 'other' }], FOUND);
  assert.equal(cardNode(pointed), 'other');
  assert.equal(cardNode(run([{ type: 'point', node: null }], pointed)), 'far');
});

void test('a click on empty ground, a drag, a click on a place or a closed tree lets it go', (): void => {
  assert.equal(cardNode(run([{ type: 'clear' }], FOUND)), null);
  assert.equal(cardNode(run([{ type: 'close' }, { type: 'open' }], FOUND)), null);
  assert.equal(cardNode(run([{ type: 'pin', node: 'other' }, { type: 'point', node: null }], FOUND)), null);
  assert.equal(cardNode(run([{ type: 'hold', node: 'far' }])), null);
});

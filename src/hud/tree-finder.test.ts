import assert from 'node:assert/strict';
import { test } from 'node:test';
import { finderTold, litPlaces, NO_FINDER, pressedStep, stepFinder } from './tree-finder.ts';
import type { FinderEvent, TreeFinder } from './tree-finder.ts';

function run(events: readonly FinderEvent[], from: TreeFinder = NO_FINDER): TreeFinder {
  return events.reduce((state: TreeFinder, event: FinderEvent): TreeFinder => stepFinder(state, event), from);
}

const NEXT: FinderEvent = { type: 'step', by: 1 };
const BACK: FinderEvent = { type: 'step', by: -1 };
const FIVE: FinderEvent = { type: 'search', places: ['a', 'b', 'c', 'd', 'e'] };

function held(...allocated: readonly string[]): FinderEvent {
  return { type: 'held', allocated };
}

function advice(at: string, allocated: readonly string[] = []): FinderEvent {
  return { type: 'mark', places: ['slack', 'breath', 'far', 'winds'], at, allocated };
}

void test('a search lights every match and says how many before it stands on one', (): void => {
  const found: TreeFinder = run([FIVE]);
  assert.deepEqual(litPlaces(found), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(finderTold(found), { source: 'search', count: 5, index: null });
});

void test('stepping walks the matches in order, wraps at both ends and says which one it stands on', (): void => {
  assert.equal(run([FIVE, NEXT]).at, 'a');
  assert.equal(run([FIVE, BACK]).at, 'e');
  assert.equal(run([FIVE, NEXT, NEXT, NEXT, NEXT, NEXT, NEXT]).at, 'a');
  assert.equal(run([FIVE, NEXT, BACK]).at, 'e');
  assert.equal(finderTold(run([FIVE, NEXT, NEXT]))?.index, 1);
});

void test('a search that finds nothing says so and has nowhere to step', (): void => {
  const none: TreeFinder = run([{ type: 'search', places: [] }, NEXT]);
  assert.deepEqual(finderTold(none), { source: 'search', count: 0, index: null });
  assert.equal(none.at, null);
});

void test('a new query starts again from the first match', (): void => {
  assert.equal(run([FIVE, NEXT, NEXT, { type: 'search', places: ['c', 'x'] }]).at, null);
});

void test('every place of one line stays marked and a mark goes when its place is taken', (): void => {
  const told: TreeFinder = run([advice('far')]);
  assert.deepEqual(litPlaces(told), ['slack', 'breath', 'far', 'winds']);
  assert.deepEqual(finderTold(told), { source: 'advice', count: 4, index: 2 });
  const one: TreeFinder = run([held('slack')], told);
  assert.deepEqual(litPlaces(one), ['breath', 'far', 'winds']);
  assert.equal(one.at, 'far');
  const two: TreeFinder = run([held('slack', 'far')], one);
  assert.equal(two.at, null);
  assert.equal(run([NEXT], two).at, 'breath');
  const all: TreeFinder = run([held('slack', 'breath', 'far', 'winds')], two);
  assert.equal(finderTold(all), null);
  assert.deepEqual(litPlaces(all), []);
});

void test('a place he names that is already held keeps its mark until it is given back', (): void => {
  const told: TreeFinder = run([advice('slack', ['slack']), held('slack')]);
  assert.ok(litPlaces(told).includes('slack'));
  assert.ok(!litPlaces(run([held()], told)).includes('slack'));
});

void test('marks can be dismissed, and a search over them gives them back when it is cleared', (): void => {
  const searched: TreeFinder = run([advice('far'), FIVE, NEXT]);
  assert.equal(finderTold(searched)?.source, 'search');
  assert.deepEqual(litPlaces(searched), ['a', 'b', 'c', 'd', 'e']);
  const back: TreeFinder = run([{ type: 'clear' }], searched);
  assert.deepEqual(litPlaces(back), ['slack', 'breath', 'far', 'winds']);
  assert.deepEqual(run([{ type: 'clear' }], back), NO_FINDER);
});

void test('a click on a place in chat takes over from a search', (): void => {
  const told: TreeFinder = run([FIVE, NEXT, advice('winds')]);
  assert.equal(told.found, null);
  assert.equal(told.at, 'winds');
});

void test('a suggestion is lit beside the marks, without a count of its own, until the tree moves on', (): void => {
  const suggested: TreeFinder = run([{ type: 'suggest', place: 'q' }]);
  assert.deepEqual(litPlaces(suggested), ['q']);
  assert.equal(finderTold(suggested), null);
  assert.deepEqual(litPlaces(run([{ type: 'rest' }], suggested)), []);
  assert.deepEqual(litPlaces(run([advice('far'), { type: 'suggest', place: 'q' }])), ['slack', 'breath', 'far', 'winds', 'q']);
});

void test('what is held changes nothing for a search or for marks still to take', (): void => {
  const found: TreeFinder = run([FIVE, NEXT]);
  assert.equal(run([held('a', 'b')], found), found);
  const told: TreeFinder = run([advice('far')]);
  assert.equal(run([held('other')], told), told);
  assert.equal(run([{ type: 'rest' }], told), told);
});

void test('Enter steps on and Shift with it steps back, but not the Enter that ends a composed word', (): void => {
  const enter = { code: 'Enter', shiftKey: false, isComposing: false } as const;
  assert.equal(pressedStep(enter), 1);
  assert.equal(pressedStep({ ...enter, code: 'NumpadEnter' }), 1);
  assert.equal(pressedStep({ ...enter, shiftKey: true }), -1);
  assert.equal(pressedStep({ ...enter, isComposing: true }), null);
  assert.equal(pressedStep({ ...enter, code: 'KeyA' }), null);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTreeRest, type RestClock, type TreeRest } from './tree-rest.ts';

interface Bell extends RestClock {
  ring(): void;
  readonly waiting: () => number;
}

function bell(): Bell {
  const acts: Map<number, () => void> = new Map<number, () => void>();
  let ids: number = 0;
  return {
    after(_ms: number, act: () => void): number {
      ids += 1;
      acts.set(ids, act);
      return ids;
    },
    cancel: (id: number): void => void acts.delete(id),
    waiting: (): number => acts.size,
    ring(): void {
      const due: readonly (() => void)[] = [...acts.values()];
      acts.clear();
      for (const act of due) act();
    },
  };
}

void test('a closed tree lets go of its canvases once, and only after the wait', (): void => {
  const clock: Bell = bell();
  let rested: number = 0;
  const rest: TreeRest = createTreeRest(4000, (): void => { rested += 1; }, clock);
  rest.soon();
  rest.soon();
  assert.equal(clock.waiting(), 1);
  assert.equal(rested, 0);
  clock.ring();
  clock.ring();
  assert.equal(rested, 1);
});

void test('opening the tree again before the wait is over keeps the canvases', (): void => {
  const clock: Bell = bell();
  let rested: number = 0;
  const rest: TreeRest = createTreeRest(4000, (): void => { rested += 1; }, clock);
  rest.soon();
  rest.wake();
  clock.ring();
  rest.wake();
  assert.equal(rested, 0);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pulsable, PulseTimers } from './dom.ts';
import { pulseClass } from './dom.ts';

interface FakeNode extends Pulsable {
  readonly classes: Set<string>;
  readonly adds: string[];
  readonly removes: string[];
}

function fakeNode(): FakeNode {
  const classes: Set<string> = new Set<string>();
  const adds: string[] = [];
  const removes: string[] = [];
  return {
    classes,
    adds,
    removes,
    classList: {
      add(...tokens: string[]): void {
        for (const token of tokens) {
          classes.add(token);
          adds.push(token);
        }
      },
      remove(...tokens: string[]): void {
        for (const token of tokens) {
          classes.delete(token);
          removes.push(token);
        }
      },
      contains(token: string): boolean {
        return classes.has(token);
      },
    },
  };
}

interface FakeTimers extends PulseTimers {
  readonly active: Map<number, () => void>;
  readonly cleared: number[];
  run(id: number): void;
}

function fakeTimers(): FakeTimers {
  let nextId: number = 1;
  const active: Map<number, () => void> = new Map<number, () => void>();
  const cleared: number[] = [];
  return {
    active,
    cleared,
    setTimeout(callback: () => void): number {
      const id: number = nextId;
      nextId += 1;
      active.set(id, callback);
      return id;
    },
    clearTimeout(id: number): void {
      cleared.push(id);
      active.delete(id);
    },
    run(id: number): void {
      const callback: (() => void) | undefined = active.get(id);
      if (callback === undefined) return;
      active.delete(id);
      callback();
    },
  };
}

void test('rapid pulseClass calls cancel the previous timer and avoid redundant classList.add calls', (): void => {
  const node: FakeNode = fakeNode();
  const timers: FakeTimers = fakeTimers();
  pulseClass(node, 'hit', 180, timers);
  pulseClass(node, 'hit', 180, timers);
  pulseClass(node, 'hit', 180, timers);
  assert.deepEqual(node.adds, ['hit']);
  assert.deepEqual(timers.cleared, [1, 2]);
  assert.equal(timers.active.size, 1);
  assert.equal(node.classes.has('hit'), true);
  timers.run(3);
  assert.equal(node.classes.has('hit'), false);
  assert.deepEqual(node.removes, ['hit']);
});

void test('distinct pulse classes on the same element track independent timers', (): void => {
  const node: FakeNode = fakeNode();
  const timers: FakeTimers = fakeTimers();
  pulseClass(node, 'hit', 180, timers);
  pulseClass(node, 'mend', 240, timers);
  assert.equal(timers.active.size, 2);
  timers.run(1);
  assert.equal(node.classes.has('hit'), false);
  assert.equal(node.classes.has('mend'), true);
  timers.run(2);
  assert.equal(node.classes.has('mend'), false);
});

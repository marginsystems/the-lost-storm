import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { BetterMarks } from './better-marks.ts';
import { createBetterMarks } from './better-marks.ts';

const BOOTS: ItemInstance = { uid: 7, base: 'mudcaked_boots', rarity: 'common', level: 1, affixes: [], ledger: null };

void test('a forgotten verdict is weighed again although nothing worn changed', (): void => {
  const tasks: (() => void)[] = [];
  let verdict: boolean = true;
  const marks: BetterMarks = createBetterMarks({ next: (task: () => void): number => tasks.push(task), cancel: (): void => undefined }, (): string => 'same', (): boolean => verdict, (): void => undefined);
  marks.ask([BOOTS]);
  tasks.shift()?.();
  assert.equal(marks.has(BOOTS.uid), true);
  verdict = false;
  marks.ask([BOOTS]);
  assert.equal(tasks.length, 0);
  marks.forget();
  assert.equal(marks.knows(BOOTS.uid), false);
  marks.ask([BOOTS]);
  tasks.shift()?.();
  assert.equal(marks.knows(BOOTS.uid), true);
  assert.equal(marks.has(BOOTS.uid), false);
});

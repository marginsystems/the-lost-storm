import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setDitherMark } from './layer.ts';

void test('a failed title backdrop settles without waking its own class observer again', (): void => {
  const marks: Set<string> = new Set<string>(['ready']);
  let mutations: number = 0;
  const classes: Pick<DOMTokenList, 'contains' | 'toggle'> = {
    contains: (name: string): boolean => marks.has(name),
    toggle(name: string, force?: boolean): boolean {
      mutations += 1;
      const present: boolean = force ?? !marks.has(name);
      if (present) marks.add(name);
      else marks.delete(name);
      return present;
    },
  };
  const paint = (ok: boolean): void => setDitherMark(classes, 'dithered', ok);
  paint(false);
  assert.equal(mutations, 0);
  paint(true);
  paint(true);
  assert.equal(mutations, 1);
  assert.equal(marks.has('dithered'), true);
  paint(false);
  paint(false);
  setDitherMark(classes, null, true);
  assert.equal(mutations, 2);
  assert.deepEqual([...marks], ['ready']);
});

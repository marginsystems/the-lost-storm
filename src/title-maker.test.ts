import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TITLE_GATE } from './title-gate.ts';
import { makerRests, TITLE_MAKER } from './title-maker.ts';

const titleWith = (...names: readonly string[]): { readonly classList: ClassNames } => ({ classList: { contains: (token: string): boolean => names.includes(token) } });

interface ClassNames {
  contains(token: string): boolean;
}

void test('the credit answers on the title and rests from the moment the title opens until it is back', (): void => {
  assert.equal(makerRests(titleWith()), false);
  assert.equal(makerRests(titleWith('ready')), false);
  assert.equal(makerRests(titleWith('ready', 'opening')), true);
  assert.equal(makerRests(titleWith('ready', 'clear', 'gone')), true);
});

void test('it rests on the marks the gate puts on the title', (): void => {
  assert.deepEqual(TITLE_MAKER.leavingClasses, [TITLE_GATE.marks.opening, TITLE_GATE.goneClass]);
});

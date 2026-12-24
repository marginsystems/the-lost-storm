import assert from 'node:assert/strict';
import { test } from 'node:test';
import moments from '../../data/moments.json' with { type: 'json' };
import { momentLibrary } from './parse-moments.ts';
import { ContentError } from './read.ts';

const RULE = { from: 5, to: 20, perLevel: 0.25, max: 0.8 } as const;

function read(joining: unknown): unknown {
  return momentLibrary({ ...moments, joining }, 'moments').joining;
}

void test('a moment library may say how echoes join a fight, and one that does not carries no rule', (): void => {
  assert.deepEqual(read(RULE), RULE);
  assert.equal(read(undefined), undefined);
});

void test('a joining rule that ends before it starts or passes a sure chance is refused', (): void => {
  assert.throws((): unknown => read({ ...RULE, to: 4 }), ContentError);
  assert.throws((): unknown => read({ ...RULE, max: 1.2 }), ContentError);
});

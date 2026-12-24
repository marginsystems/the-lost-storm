import assert from 'node:assert/strict';
import { test } from 'node:test';
import { looseBones } from './loose-bones.ts';
import { ContentError } from './read.ts';

const SHIN: Readonly<Record<string, unknown>> = { joint: 'shin', from: [0, 0, 0], to: [0, 0.4, 0], thick: 0.04 };

void test('a body that falls apart names each loose bone with its two ends and how thick it is', (): void => {
  assert.deepEqual(looseBones([SHIN], 'loose'), [SHIN]);
});

void test('a bone with no length, no thickness or a second copy is refused', (): void => {
  assert.throws((): unknown => looseBones([{ ...SHIN, to: [0, 0, 0] }], 'loose'), ContentError);
  assert.throws((): unknown => looseBones([{ ...SHIN, thick: 0 }], 'loose'), ContentError);
  assert.throws((): unknown => looseBones([SHIN, SHIN], 'loose'), ContentError);
});

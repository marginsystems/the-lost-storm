import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jointIn, seated } from './mage-worn-parts.ts';

const JOINTS: readonly string[] = ['hips', 'neck', 'head'];

void test('every pull points at the place of its own joint, and empty places point at the first', (): void => {
  assert.deepEqual(seated(JOINTS, [['head', 0.7], ['neck', 0.3]]), [2, 1, 0, 0]);
  assert.deepEqual(seated(JOINTS, []), [0, 0, 0, 0]);
  assert.equal(jointIn(JOINTS, 'neck'), 1);
});

void test('a joint the skeleton does not have is refused, never traded for another', (): void => {
  assert.throws((): unknown => jointIn(JOINTS, 'tail'), /tail/);
  assert.throws((): unknown => seated(JOINTS, [['neck', 0.5], ['tail', 0.5]]), /tail/);
});

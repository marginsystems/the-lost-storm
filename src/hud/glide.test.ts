import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GLIDE, glideFrames } from './glide.ts';

void test('an element that changed its place starts where its middle was and ends at rest', (): void => {
  const frames: Keyframe[] | null = glideFrames({ left: 100, top: 40, width: 200, height: 80 }, { left: 20, top: 240, width: 300, height: 120 });
  assert.deepEqual(frames, [{ transform: 'translate(30px, -220px)' }, { transform: 'translate(0, 0)' }]);
});

void test('an element that stayed where it was does not move', (): void => {
  const box = { left: 10, top: 10, width: 50, height: 20 };
  assert.equal(glideFrames(box, box), null);
  assert.equal(glideFrames(box, { ...box, left: box.left + GLIDE.least / 2 }), null);
});

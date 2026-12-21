import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group } from 'three';
import { loadedModel } from './loaded-model.ts';

void test('cached models share the scene and clips without retaining the parser or its input buffers', (): void => {
  const parsed = { scene: new Group(), animations: [new AnimationClip()], parser: { body: new ArrayBuffer(16) } };
  const kept = loadedModel(parsed);
  assert.equal(kept.scene, parsed.scene);
  assert.equal(kept.animations, parsed.animations);
  assert.deepEqual(Object.keys(kept).toSorted(), ['animations', 'scene']);
  assert.ok('parser' in parsed);
});

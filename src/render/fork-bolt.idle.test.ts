import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import type { ForkView } from './fork-bolt.ts';
import { createForkView } from './fork-bolt.ts';

void test('the bolt is drawn only while it shows', (): void => {
  const scene: Scene = new Scene();
  const fork: ForkView = createForkView(scene);
  const shown = (): readonly boolean[] => scene.children.map((child): boolean => child.visible);
  assert.deepEqual(shown(), [false]);
  fork.update({ shown: 0.6, seed: 0.37, angle: 1 }, 4, 5);
  assert.deepEqual(shown(), [true]);
  fork.update({ shown: 0, seed: 0.37, angle: 1 }, 4, 5);
  assert.deepEqual(shown(), [false]);
});

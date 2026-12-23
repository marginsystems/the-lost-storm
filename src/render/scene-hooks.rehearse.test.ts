import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import type { SceneHook } from './scene-hooks.ts';
import { beforeScene, repeatableHook, repeatableHooksOf } from './scene-hooks.ts';

const ONCE: SceneHook = (): void => undefined;

void test('only the steps marked as safe to run again are offered to a rehearsal, and only while they are hooked to that scene', (): void => {
  const scene: Scene = new Scene();
  const again: SceneHook = repeatableHook((): void => undefined);
  beforeScene(scene, ONCE);
  const unhook: () => void = beforeScene(scene, again);
  assert.deepEqual(repeatableHooksOf(scene), [again]);
  assert.deepEqual(repeatableHooksOf(new Scene()), []);
  unhook();
  assert.deepEqual(repeatableHooksOf(scene), []);
});

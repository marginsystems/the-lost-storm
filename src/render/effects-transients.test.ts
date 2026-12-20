import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Scene } from 'three';
import { createTransients } from './effects-transients.ts';

void test('a transient is added to the scene, ticked from zero, and removed once its time is up', (): void => {
  const scene: Scene = new Scene();
  const transients = createTransients(scene);
  const group: Group = new Group();
  const ticks: number[] = [];
  transients.add(group, 1, (t: number): void => void ticks.push(t), null);
  assert.deepEqual(ticks, [0]);
  assert.equal(group.parent, scene);
  transients.update(0.5);
  assert.deepEqual(ticks, [0, 0.5]);
  transients.update(0.5);
  assert.deepEqual(ticks, [0, 0.5]);
  assert.equal(group.parent, null);
});

void test('cancelling an owner ends only its transients on the next update', (): void => {
  const scene: Scene = new Scene();
  const transients = createTransients(scene);
  const mine: Group = new Group();
  const theirs: Group = new Group();
  transients.add(mine, 10, (): void => undefined, 4);
  transients.add(theirs, 10, (): void => undefined, 5);
  transients.cancel(4);
  transients.update(0.1);
  assert.equal(mine.parent, null);
  assert.equal(theirs.parent, scene);
});

void test('clearing removes every transient at once', (): void => {
  const scene: Scene = new Scene();
  const transients = createTransients(scene);
  const group: Group = new Group();
  transients.add(group, 10, (): void => undefined, null);
  transients.clear();
  assert.equal(group.parent, null);
  transients.update(1);
});

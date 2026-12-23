import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, PointLight, Scene } from 'three';
import { createKeeperWarmup, WARMUP } from './effects-warmup.ts';

void test('keepers start parked under the floor and are hidden after the warm frames', (): void => {
  const scene: Scene = new Scene();
  const keeper: Mesh = new Mesh();
  const warmup = createKeeperWarmup(scene, [keeper]);
  assert.equal(keeper.parent, scene);
  assert.equal(keeper.position.y, WARMUP.warmDepth);
  assert.equal(keeper.frustumCulled, false);
  assert.equal(keeper.visible, true);
  for (let frame: number = 0; frame < WARMUP.warmFrames; frame += 1) warmup.update(0.001);
  assert.equal(keeper.visible, false);
});

void test('a keeper that joins after the first ones is warmed, hidden and shown with them', (): void => {
  const scene: Scene = new Scene();
  const late: Mesh = new Mesh();
  const warmup = createKeeperWarmup(scene, [new Mesh()]);
  for (let frame: number = 0; frame < WARMUP.warmFrames; frame += 1) warmup.update(0.001);
  warmup.join([late]);
  assert.equal(late.parent, scene);
  assert.equal(late.position.y, WARMUP.warmDepth);
  for (let frame: number = 0; frame < WARMUP.warmFrames; frame += 1) warmup.update(0.001);
  assert.equal(late.visible, false);
  const hide: () => void = warmup.show();
  assert.equal(late.visible, true);
  hide();
});

void test('a change in the lights shows the keepers again and warms them once more', (): void => {
  const scene: Scene = new Scene();
  const keeper: Mesh = new Mesh();
  const warmup = createKeeperWarmup(scene, [keeper]);
  for (let frame: number = 0; frame < WARMUP.warmFrames; frame += 1) warmup.update(0.001);
  assert.equal(keeper.visible, false);
  scene.add(new PointLight());
  warmup.update(WARMUP.lightCheckSeconds);
  assert.equal(keeper.visible, true);
  for (let frame: number = 0; frame < WARMUP.warmFrames; frame += 1) warmup.update(0.001);
  assert.equal(keeper.visible, false);
});

void test('showing the keepers reveals the hidden ones and the returned function hides them again', (): void => {
  const scene: Scene = new Scene();
  const keeper: Mesh = new Mesh();
  const warmup = createKeeperWarmup(scene, [keeper]);
  for (let frame: number = 0; frame < WARMUP.warmFrames; frame += 1) warmup.update(0.001);
  const hide: () => void = warmup.show();
  assert.equal(keeper.visible, true);
  hide();
  assert.equal(keeper.visible, false);
});

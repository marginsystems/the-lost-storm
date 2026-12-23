import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import type { World } from '../../sim/world/types.ts';
import { shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { LevelLight, LevelLightPose } from './level-light.ts';
import { createLevelLight, LEVEL_LIGHT, levelLightPose } from './level-light.ts';

const FRAME: number = 1 / 60;

void test('the light shoots up at once, then lifts off the ground and fades with no jump between frames', (): void => {
  assert.ok(levelLightPose(0.15).head > 0.7);
  assert.ok(levelLightPose(0.1).strength > 0.95);
  assert.equal(levelLightPose(0.4).tail, 0);
  assert.ok(levelLightPose(1.3).tail > 0.8);
  let before: LevelLightPose = levelLightPose(0);
  for (let age: number = FRAME; age < LEVEL_LIGHT.total + 0.1; age += FRAME) {
    const now: LevelLightPose = levelLightPose(age);
    assert.ok(age < 0.1 || Math.abs(now.strength - before.strength) < 0.06);
    before = now;
  }
  assert.equal(before.strength, 0);
});

void test('it stands on the hero who levelled, follows them and goes out by itself', (): void => {
  const world: World = shapeArena([]);
  const parent: Group = new Group();
  const light: LevelLight = createLevelLight(parent);
  const mesh = must(parent.children[0], 'light');
  light.update(FRAME, world);
  assert.equal(mesh.visible, false);
  light.rise(world.player.id);
  light.update(FRAME, world);
  assert.equal(mesh.visible, true);
  world.player.pos.x += 2;
  light.update(FRAME, world);
  assert.equal(mesh.position.x, world.player.pos.x);
  for (let age: number = 0; age < LEVEL_LIGHT.total + 0.1; age += FRAME) light.update(FRAME, world);
  assert.equal(mesh.visible, false);
  light.rise(world.player.id);
  light.update(FRAME, world);
  world.player.alive = false;
  light.update(FRAME, world);
  assert.equal(mesh.visible, false);
});

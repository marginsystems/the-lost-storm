import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import type { LootLight, LootLights } from './loot-lights.ts';
import { createLootLights } from './loot-lights.ts';

const FRAME: number = 1 / 60;
const SECOND: number = 60;

function shown(lights: LootLights): readonly boolean[] {
  return lights.meshes.map((mesh: Object3D): boolean => mesh.visible);
}

function run(lights: LootLights, frames: number): void {
  for (let frame: number = 0; frame < frames; frame += 1) lights.update(frame * FRAME, FRAME);
}

void test('with nothing on the ground no light is drawn', (): void => {
  const lights: LootLights = createLootLights();
  assert.ok(shown(lights).every((on: boolean): boolean => !on), 'before the first frame');
  run(lights, 2);
  assert.ok(shown(lights).every((on: boolean): boolean => !on), 'and after it');
});

void test('a find brings back the lights it uses and no others, and taking it hides them again', (): void => {
  const lights: LootLights = createLootLights();
  const glint: LootLight = lights.add('glint', '#8fb8ff', 0, 0.3);
  glint.place(4, 0, 6);
  glint.show(true);
  run(lights, SECOND);
  assert.deepEqual(shown(lights), [false, false, false, true], 'a glint has no pool, shaft or bolt');
  const shaft: LootLight = lights.add('shaft', '#f1d06b', 1, 0.6);
  shaft.place(5, 0, 6);
  shaft.show(true);
  run(lights, SECOND);
  assert.deepEqual(shown(lights), [true, true, false, true]);
  glint.release();
  shaft.release();
  run(lights, SECOND * 4);
  assert.deepEqual(shown(lights), [false, false, false, false]);
});

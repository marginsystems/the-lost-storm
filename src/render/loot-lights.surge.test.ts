import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { InstancedMesh } from 'three';
import type { LootLight, LootLights } from './loot-lights.ts';
import { createLootLights, LOOT_LIGHT } from './loot-lights.ts';

const FRAME: number = 1 / 60;
const SHAFTS: number = 1;
const GLINTS: number = 3;

interface Drawn {
  readonly count: number;
  part(name: string, instance: number, part: number): number;
}

function isBatch(object: Object3D | undefined): object is InstancedMesh {
  return object instanceof InstancedMesh;
}

function drawn(lights: LootLights, index: number): Drawn {
  const mesh: Object3D | undefined = lights.meshes[index];
  if (!isBatch(mesh)) throw new Error(`no batch ${index}`);
  return {
    count: mesh.count,
    part: (name: string, instance: number, part: number): number => mesh.geometry.getAttribute(name).getComponent(instance, part),
  };
}

function run(lights: LootLights, seconds: number, each: () => void): void {
  for (let at: number = 0; at < seconds; at += FRAME) {
    lights.update(at, FRAME);
    each();
  }
}

void test('a light that waited for its item to land shoots up past its height, then settles', (): void => {
  const lights: LootLights = createLootLights();
  const light: LootLight = lights.add('shaft', '#f1d06b', 0, 0.3);
  light.show(false);
  run(lights, 0.4, (): void => assert.equal(drawn(lights, SHAFTS).count, 0));
  light.show(true);
  const heights: number[] = [];
  run(lights, 3, (): void => {
    light.show(true);
    if (drawn(lights, SHAFTS).count > 0) heights.push(drawn(lights, SHAFTS).part('aSize', 0, 1));
  });
  assert.ok(Math.max(...heights) > LOOT_LIGHT.shaft.height * 1.05);
  assert.ok(Math.abs((heights.at(-1) ?? 0) - LOOT_LIGHT.shaft.height) < 0.001);
});

void test('a light taken or put out in the middle of its surge fades from where it is, never in one frame', (): void => {
  const endings: readonly ((light: LootLight) => void)[] = [(light: LootLight): void => light.release(), (light: LootLight): void => light.show(false)];
  for (const end of endings) {
    const lights: LootLights = createLootLights();
    const light: LootLight = lights.add('shaft', '#f1d06b', 0, 0.3);
    light.show(false);
    run(lights, 0.4, (): void => undefined);
    light.show(true);
    run(lights, 0.12, (): void => undefined);
    let last: number = drawn(lights, SHAFTS).part('aGlow', 0, 0);
    assert.ok(last > LOOT_LIGHT.shaft.glow);
    end(light);
    run(lights, 1.5, (): void => {
      const now: number = drawn(lights, SHAFTS).count > 0 ? drawn(lights, SHAFTS).part('aGlow', 0, 0) : 0;
      assert.ok(last - now < LOOT_LIGHT.shaft.glow * 0.25, `${last} to ${now}`);
      last = now;
    });
    assert.equal(drawn(lights, SHAFTS).count, 0);
  }
});

void test('an item already lying there when the hero arrives fades in without a surge', (): void => {
  const lights: LootLights = createLootLights();
  const light: LootLight = lights.add('shaft', '#f1d06b', 0, 0.3);
  light.show(true);
  run(lights, 1, (): void => {
    if (drawn(lights, SHAFTS).count > 0) assert.ok(Math.abs(drawn(lights, SHAFTS).part('aSize', 0, 1) - LOOT_LIGHT.shaft.height) < 0.001);
  });
});

void test('a floor full of magic drops never hides a rare one', (): void => {
  const lights: LootLights = createLootLights();
  for (let index: number = 0; index < LOOT_LIGHT.capacity + 10; index += 1) lights.add('glow', '#6fa8ff', 0, 0.1).show(true);
  lights.add('shaft', '#f1d06b', 0, 0.3).show(true);
  run(lights, 1, (): void => undefined);
  assert.equal(drawn(lights, SHAFTS).count, LOOT_LIGHT.capacity);
  assert.ok(Math.abs(drawn(lights, SHAFTS).part('aSize', 0, 1) - LOOT_LIGHT.shaft.height) < 0.001);
  assert.ok(Math.abs(drawn(lights, SHAFTS).part('aSize', 1, 1) - LOOT_LIGHT.glow.height) < 0.001);
});

void test('a released light fades out and leaves no glint behind', (): void => {
  const lights: LootLights = createLootLights();
  const light: LootLight = lights.add('glow', '#6fa8ff', 0, 0.3);
  light.show(true);
  run(lights, 1, (): void => undefined);
  assert.equal(drawn(lights, GLINTS).count, 1);
  light.release();
  run(lights, 2, (): void => undefined);
  assert.equal(drawn(lights, GLINTS).count, 0);
});

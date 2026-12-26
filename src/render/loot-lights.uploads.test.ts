import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { InstancedBufferAttribute, InstancedMesh, ShaderMaterial } from 'three';
import type { LootLights } from './loot-lights.ts';
import { createLootLights } from './loot-lights.ts';

function isBatch(object: Object3D): object is InstancedMesh {
  return object instanceof InstancedMesh;
}

function bufferVersions(lights: LootLights): number[] {
  return lights.meshes.flatMap((batch: Object3D): number[] => {
    assert.ok(isBatch(batch));
    const versions: number[] = [batch.instanceMatrix.version];
    for (const name of ['aSize', 'aTint', 'aGlow', 'aShade', 'aSeed']) {
      const attribute: unknown = batch.geometry.getAttribute(name);
      assert.ok(attribute instanceof InstancedBufferAttribute);
      versions.push(attribute.version);
    }
    return versions;
  });
}

void test('settled loot keeps shimmering without uploading identical buffers, and wakes on changes', (): void => {
  const lights: LootLights = createLootLights();
  const shaft = lights.add('shaft', '#f1d06b', 0, 0.3);
  const bolt = lights.add('bolt', '#ffffff', 0, 0.7);
  shaft.place(1, 2, 3);
  shaft.show(false);
  shaft.show(true);
  bolt.show(true);
  for (let frame: number = 0; frame < 180; frame += 1) lights.update(frame / 60, 1 / 60);
  const still: number[] = bufferVersions(lights);
  assert.ok(still.every((version: number): boolean => version > 0));
  shaft.place(1, 2, 3);
  shaft.show(true);
  bolt.show(true);
  lights.update(4, 1 / 60);
  assert.deepEqual(bufferVersions(lights), still);
  const mesh = lights.meshes[1];
  assert.ok(mesh instanceof InstancedMesh && mesh.material instanceof ShaderMaterial);
  assert.equal(mesh.material.uniforms['uTime']?.value, 4);
  shaft.place(1, 8, 3);
  lights.update(5, 1 / 60);
  assert.equal(mesh.instanceMatrix.array[13], 8);
  assert.notDeepEqual(bufferVersions(lights), still);
  const second = lights.add('shaft', '#ffffff', 0, 0.4);
  second.show(true);
  lights.update(6, 1 / 60);
  assert.equal(mesh.count, 2);
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 0, count: 32 }]);
  second.release();
  for (let frame: number = 0; frame < 120; frame += 1) lights.update(6 + frame / 60, 1 / 60);
  assert.equal(mesh.count, 1);
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 0, count: 16 }]);
  const remaining: number[] = bufferVersions(lights);
  lights.update(9, 1 / 60);
  assert.deepEqual(bufferVersions(lights), remaining);
  shaft.show(false);
  lights.update(10, 1 / 60);
  assert.notDeepEqual(bufferVersions(lights), remaining);
  lights.clear();
  lights.update(11, 1 / 60);
  assert.equal(mesh.count, 0);
});

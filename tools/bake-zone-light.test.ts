import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material } from '@gltf-transform/core';
import { Document } from '@gltf-transform/core';
import { stageMaterials } from './bake-zone-light.ts';

void test('two models with the same source slot get unique names and keep their own reflectance', (): void => {
  const column: Material = new Document().createMaterial('stone');
  const wall: Material = new Document().createMaterial('stone');
  const columnSurfaces = stageMaterials([column], 1, { stone: [0.4, 0.5, 0.3] });
  const wallSurfaces = stageMaterials([wall], 3, { stone: [0.1, 0.2, 0.3] });

  assert.notEqual(column.getName(), wall.getName());
  assert.deepEqual({ ...columnSurfaces }, { [column.getName()]: [0.4, 0.5, 0.3] });
  assert.deepEqual({ ...wallSurfaces }, { [wall.getName()]: [0.1, 0.2, 0.3] });
});

void test('an authored numeric suffix keeps its own mapping and an unmapped slot keeps its source color', (): void => {
  const model: Document = new Document();
  const stone: Material = model.createMaterial('stone');
  const inlay: Material = model.createMaterial('stone.001');
  const fallback: Material = model.createMaterial('toString').setBaseColorFactor([0.2, 0.3, 0.4, 1]);
  const surfaces = stageMaterials([stone, inlay, fallback], 0, { stone: [0.5, 0.5, 0.5], 'stone.001': [0.1, 0.2, 0.3] });

  assert.equal(new Set([stone.getName(), inlay.getName(), fallback.getName()]).size, 3);
  assert.deepEqual({ ...surfaces }, { [stone.getName()]: [0.5, 0.5, 0.5], [inlay.getName()]: [0.1, 0.2, 0.3] });
  assert.deepEqual(fallback.getBaseColorFactor(), [0.2, 0.3, 0.4, 1]);
});

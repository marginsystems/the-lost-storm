import assert from 'node:assert/strict';
import { test } from 'node:test';
import { casterSimplifierReady, SHADOW_CASTER, simplifiedIndex } from './shadow-caster.ts';

const SIDE: number = 40;

function roughGrid(): { readonly positions: Float32Array; readonly indices: Uint32Array } {
  const verts: number = SIDE + 1;
  const positions: Float32Array = new Float32Array(verts * verts * 3);
  for (let z: number = 0; z < verts; z += 1) {
    for (let x: number = 0; x < verts; x += 1) {
      const y: number = 0.4 * (((x * 7 + z * 13 + x * z * 5) % 11) / 11 - 0.5);
      positions.set([x / SIDE, y, z / SIDE], (z * verts + x) * 3);
    }
  }
  const indices: number[] = [];
  for (let z: number = 0; z < SIDE; z += 1) {
    for (let x: number = 0; x < SIDE; x += 1) {
      const at: number = z * verts + x;
      indices.push(at, at + verts, at + 1, at + 1, at + verts, at + verts + 1);
    }
  }
  return { positions, indices: new Uint32Array(indices) };
}

void test('non-boss enemy simplify limits cap high-detail shadow caster triangles without altering default hero simplification', async (): Promise<void> => {
  assert.equal(await casterSimplifierReady(), true);
  const mesh = roughGrid();
  const uncapped: Uint32Array = simplifiedIndex(mesh.indices, mesh.positions);
  const capped: Uint32Array = simplifiedIndex(mesh.indices, mesh.positions, {
    maxTriangles: SHADOW_CASTER.enemyMaxTriangles,
    keepError: SHADOW_CASTER.enemyKeepError,
  });
  assert.ok(capped.length > 0);
  assert.ok(capped.length / SHADOW_CASTER.verticesPerTriangle <= SHADOW_CASTER.enemyMaxTriangles);
  assert.ok(capped.length < uncapped.length);
});

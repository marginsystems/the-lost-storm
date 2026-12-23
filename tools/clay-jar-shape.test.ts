import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { clayJar, SQUAT_JAR, TALL_JAR, wallRadius } from './clay-jar-shape.ts';
import type { JarMesh, JarPlan } from './clay-jar-shape.ts';

const JARS: readonly JarPlan[] = [TALL_JAR, SQUAT_JAR];
const ROOM: { readonly triangles: number; readonly radius: number; readonly height: number } = { triangles: 1000, radius: 0.33, height: 0.82 };

function vector(values: Float32Array, index: number): Vector3 {
  return new Vector3().fromArray(values, index * 3);
}

void test('a clay jar stands on the ground, fits the room an urn takes and stays light to draw', (): void => {
  for (const plan of JARS) {
    const { positions, indices }: JarMesh = clayJar(plan);
    assert.ok(indices.length / 3 < ROOM.triangles);
    let lowest: number = Number.POSITIVE_INFINITY;
    for (let index: number = 0; index < positions.length / 3; index += 1) {
      const at: Vector3 = vector(positions, index);
      lowest = Math.min(lowest, at.y);
      assert.ok(Math.hypot(at.x, at.z) < ROOM.radius && at.y < ROOM.height);
    }
    assert.equal(lowest, 0);
  }
});

void test('every face of a jar looks outwards, the same way as its normals', (): void => {
  for (const plan of JARS) {
    const { positions, normals, indices }: JarMesh = clayJar(plan);
    for (let corner: number = 0; corner < indices.length; corner += 3) {
      const [a, b, c]: Uint16Array<ArrayBuffer> = indices.subarray(corner, corner + 3);
      assert.ok(a !== undefined && b !== undefined && c !== undefined);
      const from: Vector3 = vector(positions, a);
      const face: Vector3 = vector(positions, b).sub(from).cross(vector(positions, c).sub(from));
      const shown: Vector3 = vector(normals, a).add(vector(normals, b)).add(vector(normals, c));
      assert.ok(face.dot(shown) > 0);
    }
  }
});

void test('the wall of a jar is widest at its belly and gone above its rim', (): void => {
  assert.ok(wallRadius(TALL_JAR, 0.4) > wallRadius(TALL_JAR, 0.1));
  assert.ok(wallRadius(TALL_JAR, 0.4) > wallRadius(TALL_JAR, 0.64));
  assert.equal(wallRadius(TALL_JAR, 2), 0);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Accessor, Document, Material, Primitive } from '@gltf-transform/core';
import sharp from 'sharp';
import { Vector2, Vector3 } from 'three';
import { must } from '../test/support.ts';
import { modelFiles } from './model-size.ts';

const GOLEM = {
  edge: 1024, faces: 2890, tangentError: 0.025, roughnessSpread: 10,
  chinAbove: 0.016, chinRadius: 0.0016, slitRise: 0.001, wingSpan: 0.04382, tolerance: 0.00001,
} as const;

function checkChart(part: Primitive): number {
  const position: Accessor = must(part.getAttribute('POSITION'), 'bind pose');
  const uv: Accessor = must(part.getAttribute('TEXCOORD_0'), 'UVs');
  const normal: Accessor = must(part.getAttribute('NORMAL'), 'normals');
  const tangent: Accessor = must(part.getAttribute('TANGENT'), 'tangents');
  const indices: Accessor = must(part.getIndices(), 'indices');
  for (const semantic of ['JOINTS_0', 'WEIGHTS_0', 'TEXCOORD_0', 'TANGENT']) {
    assert.equal(part.getAttribute(semantic)?.getCount(), position.getCount(), semantic);
  }
  for (let vertex: number = 0; vertex < position.getCount(); vertex += 1) {
    const frame: number[] = tangent.getElement(vertex, []);
    const t: Vector3 = new Vector3().fromArray(frame);
    const n: Vector3 = new Vector3().fromArray(normal.getElement(vertex, []));
    assert.ok(Math.abs(n.dot(t)) < GOLEM.tangentError && Math.abs(t.length() - 1) < GOLEM.tangentError);
    assert.equal(Math.abs(frame[3] ?? 0), 1);
  }
  const corner = (i: number): Vector2 => new Vector2().fromArray(uv.getElement(indices.getScalar(i), []));
  const at = (attribute: Accessor, i: number): Vector3 => new Vector3().fromArray(attribute.getElement(indices.getScalar(i), []));
  for (let i: number = 0; i < indices.getCount(); i += 3) {
    const a: Vector2 = corner(i);
    const b: Vector2 = corner(i + 1);
    const c: Vector2 = corner(i + 2);
    assert.ok(Math.abs(b.sub(a).cross(c.sub(a))) > 0, 'collapsed UV triangle');
    const origin: Vector3 = at(position, i);
    const face: Vector3 = at(position, i + 1).sub(origin).cross(at(position, i + 2).sub(origin));
    const mean: Vector3 = at(normal, i).add(at(normal, i + 1)).add(at(normal, i + 2));
    assert.ok(face.dot(mean) > 0, 'collapsed or inverted stone facet');
  }
  return indices.getCount() / 3;
}

void test('the carved Golem keeps its wingspan, skinned triangles and detailed atlas across every part', async (): Promise<void> => {
  const doc: Document = await (await modelFiles()).read('public/models/creatures/golem.glb');
  const parts: Primitive[] = must(doc.getRoot().listMeshes()[0], 'Goleling').listPrimitives();
  assert.equal(parts.length, 4);
  checkCarving(parts);
  assert.equal(doc.getRoot().listTextures().length, 3);
  let faces: number = 0;
  for (const part of parts) {
    faces += checkChart(part);
    const material: Material = must(part.getMaterial(), 'surface');
    assert.equal(material.getExtras()['heroSurface'], true);
    for (const map of [material.getBaseColorTexture(), material.getNormalTexture(), material.getMetallicRoughnessTexture()]) {
      assert.deepEqual(map?.getSize(), [GOLEM.edge, GOLEM.edge]);
    }
  }
  assert.equal(faces, GOLEM.faces);
  const packed: Uint8Array = must(parts[0]?.getMaterial()?.getMetallicRoughnessTexture()?.getImage(), 'roughness');
  const stats = await sharp(packed).stats();
  assert.ok(must(stats.channels[1], 'green').stdev > GOLEM.roughnessSpread);
});

function vertices(parts: readonly Primitive[], material: string): Vector3[] {
  const part: Primitive = must(parts.find((p: Primitive): boolean => p.getMaterial()?.getName() === material), material);
  const position: Accessor = must(part.getAttribute('POSITION'), material);
  return Array.from({ length: position.getCount() }, (_: unknown, i: number): Vector3 => new Vector3().fromArray(position.getElement(i, [])));
}

function checkCarving(parts: readonly Primitive[]): void {
  const shell: Vector3[] = vertices(parts, 'Goleling_Main');
  const span: number[] = shell.map((p: Vector3): number => p.x);
  assert.ok(Math.abs(Math.max(...span) - Math.min(...span) - GOLEM.wingSpan) < GOLEM.tolerance);
  const chin: Vector3[] = shell.filter((p: Vector3): boolean => p.z < GOLEM.chinAbove);
  assert.ok(chin.length > 0 && chin.every((p: Vector3): boolean => Math.abs(p.x) < GOLEM.chinRadius));
  const eyes: Vector3[] = vertices(parts, 'Eye_Black');
  for (const side of [-1, 1]) {
    const slit: Vector3[] = eyes.filter((p: Vector3): boolean => p.x * side > 0).toSorted((a: Vector3, b: Vector3): number => side * (a.x - b.x));
    const inner: Vector3 = must(slit.at(0), 'inner corner');
    const outer: Vector3 = must(slit.at(-1), 'outer corner');
    assert.ok(outer.z - inner.z > GOLEM.slitRise);
  }
}

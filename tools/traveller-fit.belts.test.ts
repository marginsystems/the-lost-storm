import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document, type Accessor, type Mesh } from '@gltf-transform/core';
import { Vector3 } from 'three';
import { required } from './mage-worn-parts.ts';
import { fitBelts } from './traveller-fit.ts';

interface Strap {
  readonly band: Accessor;
  readonly stud: Accessor;
}

function at(part: Accessor, index: number): Vector3 {
  return new Vector3().fromArray(part.getElement(index, []));
}

function points(document: Document, mesh: Mesh, positions: readonly number[]): Accessor {
  const normals: Accessor = document.createAccessor().setType('VEC3').setArray(Float32Array.from(positions, (_n: number, i: number): number => i % 3 === 2 ? 1 : 0));
  const vertices: Accessor = document.createAccessor().setType('VEC3').setArray(Float32Array.from(positions));
  mesh.addPrimitive(document.createPrimitive().setAttribute('POSITION', vertices).setAttribute('NORMAL', normals));
  return vertices;
}

void test('the two waist straps stay separate with a low buckle and centred rivets on each band', (): void => {
  const document: Document = new Document();
  const coat = document.createMesh();
  document.createNode('Ranger_Body').setMesh(coat);
  const lining: Accessor = points(document, coat, [0, 1.2, 0.129]);
  const before: number[] = lining.getElement(0, []);
  const straps = (['Ranger_Belt_1', 'Ranger_Belt_2'] as const).map((name: string, index: number): Strap => {
    const mesh: Mesh = document.createMesh();
    document.createNode(name).setMesh(mesh);
    const y: number = index === 0 ? 1.21 : 1.152;
    const band: Accessor = points(document, mesh, [0, y - 0.027, 0.11, 0, y + 0.027, 0.11, 0, y, 0.136, -0.17, y, -0.045, 0, y, -0.116, 0.03, y, 0.123, -0.03, y, 0.123, 0.147, y, 0]);
    const stud: Accessor = points(document, mesh, [-0.174, y, -0.045, -0.174, y + 0.005, -0.045]);
    required(mesh.listPrimitives()[1], 'rivet').setMaterial(document.createMaterial('trim'));
    return { band, stud };
  });
  fitBelts(document);
  assert.deepEqual(lining.getElement(0, []), before);
  const [upper, lower] = straps;
  assert.ok(upper !== undefined && lower !== undefined);
  const gap: number = at(upper.band, 0).y - at(lower.band, 1).y;
  assert.ok(gap > 0.004 && gap < 0.011);
  assert.ok(at(lower.band, 7).x - at(upper.band, 7).x > 0.003);
  for (const { band, stud } of straps) {
    const height: number = at(band, 1).y - at(band, 0).y;
    const { x, y, z } = at(band, 2);
    assert.ok(height > 0.027 && height < 0.041);
    assert.ok(x === 0 && z > 0.117 && z < 0.128);
    const rear: Vector3 = at(band, 4);
    assert.ok(rear.z > -0.104 && rear.z < -0.098);
    const right: Vector3 = at(band, 5);
    assert.ok(right.x < 0.027 && right.x > 0.021);
    assert.equal(right.x, -at(band, 6).x);
    assert.equal(y, at(stud, 0).y);
    assert.equal(y, at(band, 3).y);
    assert.ok(Math.abs(at(stud, 1).y - y - 0.005) < 0.00001);
  }
});

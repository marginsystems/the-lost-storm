import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { BufferAttribute, InterleavedBufferAttribute } from 'three';
import { coatBody } from './beast-coat.ts';
import { OPEN_GATE } from './paced-work.ts';

type Attribute = BufferAttribute | InterleavedBufferAttribute;

function box(inward: boolean): Mesh {
  const geometry: BoxGeometry = new BoxGeometry(1, 1, 1);
  if (inward) {
    const normal: Attribute = geometry.getAttribute('normal');
    for (let vertex: number = 0; vertex < normal.count; vertex += 1) normal.setXYZ(vertex, -normal.getX(vertex), -normal.getY(vertex), -normal.getZ(vertex));
    const corners: readonly number[] = Array.from(geometry.getIndex()?.array ?? []);
    geometry.setIndex(corners.toReversed());
  }
  return new Mesh(geometry, new MeshStandardMaterial());
}

function pointsOut(mesh: Mesh): boolean {
  const position: Attribute = mesh.geometry.getAttribute('position');
  const normal: Attribute = mesh.geometry.getAttribute('normal');
  const index: BufferAttribute | null = mesh.geometry.getIndex();
  if (index === null) return false;
  const [a, b, c, out]: readonly [Vector3, Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let corner: number = 0; corner < index.count; corner += 3) {
    a.fromBufferAttribute(position, index.getX(corner));
    b.fromBufferAttribute(position, index.getX(corner + 1)).sub(a);
    c.fromBufferAttribute(position, index.getX(corner + 2)).sub(a);
    out.fromBufferAttribute(normal, index.getX(corner));
    if (b.cross(c).dot(a) <= 0 || out.dot(a) <= 0) return false;
  }
  return true;
}

void test('a bone that was modelled inside out is turned the right way round when it is loaded', async (): Promise<void> => {
  const [right, wrong]: readonly [Mesh, Mesh] = [box(false), box(true)];
  assert.equal(pointsOut(wrong), false);
  const { geometry } = right;
  const root: Group = new Group();
  root.add(right, wrong);
  wrong.position.x = 5;
  await coatBody(root, 1, OPEN_GATE);
  assert.ok(pointsOut(wrong));
  assert.ok(pointsOut(right));
  assert.equal(right.geometry.getIndex(), geometry.getIndex());
});

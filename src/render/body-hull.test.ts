import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { bodyHull, type JointHull } from './body-hull.ts';

function limb(points: readonly (readonly [number, number, number])[]): { readonly root: Group; readonly upper: Bone; readonly lower: Bone } {
  const root: Group = new Group();
  const upper: Bone = new Bone();
  upper.name = 'upper';
  upper.position.set(0, 1, 0);
  const lower: Bone = new Bone();
  lower.name = 'lower';
  lower.position.set(0.5, 0, 0);
  upper.add(lower);
  root.add(upper);
  root.updateMatrixWorld(true);
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points.flat(), 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(points.flatMap((): number[] => [0, 1, 0, 0]), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(points.flatMap((): number[] => [1, 0, 0, 0]), 4));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  root.add(mesh);
  mesh.bind(new Skeleton([upper, lower]));
  return { root, upper, lower };
}

function has(points: readonly Vector3[], x: number, y: number, z: number): boolean {
  return points.some((point: Vector3): boolean => point.distanceTo(new Vector3(x, y, z)) < 1e-6);
}

void test('a joint knows the outermost points of its own skin, measured from the joint', (): void => {
  const { root, upper } = limb([[0, 0.8, 0], [0, 0.95, 0], [0, 1.2, 0], [0.4, 1, 0]]);
  const hull: JointHull = bodyHull(root)(upper);
  assert.ok(has(hull.all, 0, -0.2, 0));
  assert.ok(has(hull.all, 0, 0.2, 0));
  assert.ok(!has(hull.all, 0, -0.05, 0));
});

void test('points beside the bone are told from points along it', (): void => {
  const { root, upper, lower } = limb([[0, 0.7, 0], [0.4, 0.95, 0]]);
  const hull: JointHull = bodyHull(root)(upper, lower);
  assert.ok(has(hull.beside, 0, -0.3, 0));
  assert.ok(!has(hull.beside, 0.4, -0.05, 0));
});

void test('a long loose flap does not count as flesh', (): void => {
  const { root, upper } = limb([[0, 0.8, 0], [0, 1.2, 0], [0, 1, 0.2], [0, 1, -0.2], [0, 0, 0]]);
  const hull: JointHull = bodyHull(root)(upper);
  assert.ok(has(hull.all, 0, -1, 0));
  assert.ok(!has(hull.flesh, 0, -1, 0));
  assert.ok(has(hull.flesh, 0, -0.2, 0));
});

void test('a spike that sticks out behind a knee does not count as flesh', (): void => {
  const { root, upper, lower } = limb([[0, 0.9, 0], [0, 1.1, 0], [0, 1, 0.1], [0, 1, -0.1], [0.3, 0.9, 0], [-0.5, 1.05, 0]]);
  const hull: JointHull = bodyHull(root)(upper, lower);
  assert.ok(has(hull.all, -0.5, 0.05, 0));
  assert.ok(!has(hull.flesh, -0.5, 0.05, 0));
  assert.ok(has(hull.flesh, 0, -0.1, 0));
});

void test('a joint that moves no skin of its own has no points', (): void => {
  const { root, lower } = limb([[0, 0.8, 0]]);
  assert.equal(bodyHull(root)(lower).all.length, 0);
});

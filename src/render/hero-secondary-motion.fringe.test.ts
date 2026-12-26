import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferAttribute, BufferGeometry, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import type { HeroSecondaryMotion } from './hero-secondary-motion.ts';
import { createHeroSecondaryMotion } from './hero-secondary-motion.ts';

const STEP: number = 1 / 60;
const ROOT: number = 0;
const TIP: number = 1;

function piece(points: readonly number[]): SkinnedMesh {
  const geometry: BufferGeometry = new BufferGeometry();
  const weights: Float32Array = new Float32Array(points.length / 3 * 4);
  for (let index = 0; index < weights.length; index += 4) weights[index] = 1;
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(weights.length), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(weights, 4));
  geometry.setIndex([0, 1, 2]);
  geometry.addGroup(0, 3, 0);
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  mesh.bind(new Skeleton([new Bone()]));
  return mesh;
}

function at(mesh: SkinnedMesh, vertex: number): Vector3 {
  return mesh.getVertexPosition(vertex, new Vector3());
}

void test('the swept forelock trails a turn and lifts on a run without shifting the roots or temples', (): void => {
  const motion: HeroSecondaryMotion = must(createHeroSecondaryMotion('man', undefined), 'man motion');
  const lock: SkinnedMesh = piece([0.012, 1.8, 0.084, -0.01, 1.738, 0.094, 0.066, 1.728, 0.08]);
  const root: Vector3 = at(lock, ROOT);
  const tip: Vector3 = at(lock, TIP);
  const temple: Vector3 = at(lock, 2);
  motion.attach(lock, 'hair');
  for (let tick = 0; tick < 30; tick += 1) motion.step(STEP, 7.6, 0.15);
  assert.deepEqual(at(lock, ROOT), root);
  assert.deepEqual(at(lock, 2), temple);
  assert.ok(at(lock, TIP).x < tip.x - 0.003);
  assert.ok(at(lock, TIP).y > tip.y && at(lock, TIP).z > tip.z);
  assert.ok(at(lock, TIP).distanceTo(tip) < 0.006);
  motion.step(STEP, 7.6, 0.15, true);
  assert.deepEqual(at(lock, TIP), tip);
  motion.dispose();
});

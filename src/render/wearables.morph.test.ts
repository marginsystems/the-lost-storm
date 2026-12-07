import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferAttribute, BufferGeometry, MeshBasicMaterial, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { groupBodyParts } from './wearables.ts';

void test('body grouping preserves the authored shape targets and keeps their vertex indices', (): void => {
  const geometry: BufferGeometry = new BufferGeometry();
  const position: BufferAttribute = new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3);
  const delta: BufferAttribute = new BufferAttribute(new Float32Array([0, 1, 0, 0, 0, 0, 0, 0, 0]), 3);
  const normal: BufferAttribute = new BufferAttribute(new Float32Array(9), 3);
  geometry.setAttribute('position', position);
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(12), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
  geometry.setIndex([0, 1, 2]);
  geometry.morphAttributes = { position: [delta], normal: [normal] };
  geometry.morphTargetsRelative = true;
  const head: Bone = new Bone();
  head.name = 'Head';
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  mesh.bind(new Skeleton([head]));
  const influences: number[] | undefined = mesh.morphTargetInfluences;
  assert.ok(influences);
  influences[0] = 1;

  groupBodyParts(mesh, { head: ['Head'] });

  assert.notEqual(mesh.geometry, geometry);
  assert.equal(mesh.geometry.morphTargetsRelative, true);
  assert.equal(mesh.geometry.morphAttributes.position?.[0], delta);
  assert.equal(mesh.geometry.morphAttributes.normal?.[0], normal);
  assert.deepEqual(mesh.getVertexPosition(0, new Vector3()).toArray(), [0, 1, 0]);
});

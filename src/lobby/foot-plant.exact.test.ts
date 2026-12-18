import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import { lowestOf } from './foot-plant.ts';

const VERTICES: number = 400;
const BONES: number = 9;

function seeded(start: number): () => number {
  let state: number = start;
  return (): number => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

function bentFigure(): { readonly root: Group; readonly mesh: SkinnedMesh } {
  const next: () => number = seeded(11);
  const root: Group = new Group();
  const bones: Bone[] = [];
  for (let index: number = 0; index < BONES; index += 1) {
    const bone: Bone = new Bone();
    bone.position.set(next() * 0.2, 0.2 + next() * 0.1, next() * 0.1);
    (bones[index - 1] ?? root).add(bone);
    bones.push(bone);
  }
  const positions: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  const shifts: number[] = [];
  for (let vertex: number = 0; vertex < VERTICES; vertex += 1) {
    positions.push(next() - 0.5, next() * 2, next() - 0.5);
    shifts.push(next() * 0.05, -next() * 0.05, 0);
    const first: number = Math.floor(next() * BONES);
    joints.push(first, next() < 0.3 ? first : Math.floor(next() * BONES), Math.floor(next() * BONES), Math.floor(next() * BONES));
    const raw: readonly number[] = [next(), next(), next() < 0.5 ? 0 : next(), 0];
    const total: number = raw.reduce((sum: number, value: number): number => sum + value, 0);
    weights.push(...raw.map((value: number): number => value / total));
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  geometry.morphAttributes['position'] = [new Float32BufferAttribute(shifts, 3)];
  geometry.morphTargetsRelative = true;
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  mesh.morphTargetInfluences = [0.6];
  root.add(mesh);
  root.position.set(0.3, 0.1, -0.2);
  root.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));
  bones.forEach((bone: Bone, index: number): void => {
    bone.rotation.set(next() * 0.8, next() * 0.8, index * 0.1);
  });
  root.updateMatrixWorld(true);
  return { root, mesh };
}

void test('the posed lowest point is exactly the height three skins each vertex to', (): void => {
  const { root, mesh } = bentFigure();
  const indices: number[] = Array.from({ length: VERTICES }, (_: unknown, index: number): number => index);
  const point: Vector3 = new Vector3();
  let expected: number = Number.POSITIVE_INFINITY;
  for (const index of indices) expected = Math.min(expected, mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld).y);
  assert.ok(Object.is(lowestOf(root, [{ mesh, indices }]), expected));
});

void test('three still skins a vertex through its morphs, its bind matrix and each weighted bone in slot order', (): void => {
  const source: string = threeSource('objects', 'SkinnedMesh.js');
  assert.deepEqual(missingLines(threeFunction(source, 'getVertexPosition( index, target ) {'), ['super.getVertexPosition( index, target );', 'this.applyBoneTransform( index, target );']), []);
  assert.deepEqual(missingLines(threeFunction(source, 'applyBoneTransform( index, target ) {'), ['_baseVector.set( ...target, 1 );', '_baseVector.applyMatrix4( this.bindMatrix );', 'for ( let i = 0; i < 4; i ++ ) {', 'if ( weight !== 0 ) {', '_matrix4.multiplyMatrices( skeleton.bones[ boneIndex ].matrixWorld, skeleton.boneInverses[ boneIndex ] );', 'target.addScaledVector( _vector4.copy( _baseVector ).applyMatrix4( _matrix4 ), weight );', 'return target.applyMatrix4( this.bindMatrixInverse );']), []);
});

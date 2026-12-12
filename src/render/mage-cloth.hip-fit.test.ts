import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { createMageCloth } from './mage-cloth.ts';

const TOLERANCE: number = 0.00001;

void test('the upper panel follows the posed hips without inheriting the wider leg capsule', (): void => {
  const root: Group = new Group();
  const geo: BufferGeometry = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute([
    0, 0.83, -0.06, 0.015, 0.82, -0.06, -0.015, 0.82, -0.06,
    -0.2, 0.68, -0.07, 0, 0.94, -0.07, 0.2, 0.68, -0.07,
  ], 3));
  geo.setAttribute('skinIndex', new Uint16BufferAttribute([
    0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0,
    1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0,
  ], 4));
  geo.setAttribute('skinWeight', new Float32BufferAttribute([
    0.7, 0.3, 0, 0, 0.7, 0.3, 0, 0, 0.7, 0.3, 0, 0,
    1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0,
  ], 4));
  geo.setIndex([0, 1, 2, 3, 4, 5]);
  geo.morphAttributes.position = [new Float32BufferAttribute([
    0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, -0.025, 0, 0, -0.025, 0, 0, -0.025,
  ], 3)];
  geo.morphTargetsRelative = true;
  const mesh: SkinnedMesh = new SkinnedMesh(geo, new MeshStandardMaterial());
  mesh.name = 'outfit';
  const panel: Bone = new Bone();
  panel.name = 'DEF-skirt_back_chain_al001';
  const hips: Bone = new Bone();
  const left: Bone = new Bone();
  const right: Bone = new Bone();
  left.name = 'DEF-thighL';
  right.name = 'DEF-thighR';
  left.position.set(-0.1, 0.82, 0);
  right.position.set(0.1, 0.82, 0);
  root.add(mesh, panel, hips, left, right);
  root.updateMatrixWorld(true);
  mesh.bind(new Skeleton([panel, hips, left, right]));
  const cloth = createMageCloth(root, false);
  assert.ok(cloth !== null);
  const point: Vector3 = new Vector3();
  cloth.step();
  assert.ok(Math.abs(mesh.getVertexPosition(0, point).z - (-0.078)) < TOLERANCE);

  const morphs: number[] | undefined = mesh.morphTargetInfluences;
  assert.ok(morphs !== undefined);
  morphs[0] = 1;
  cloth.step();
  assert.ok(Math.abs(mesh.getVertexPosition(0, point).z - (-0.103)) < TOLERANCE);
  morphs[0] = 0;

  hips.position.z = -0.05;
  root.updateMatrixWorld(true);
  cloth.step();
  assert.ok(Math.abs(mesh.getVertexPosition(0, point).z - (-0.128)) < TOLERANCE);

  hips.position.z = 0;
  root.updateMatrixWorld(true);
  cloth.step();
  const resting: number = mesh.getVertexPosition(0, point).z;
  for (const [gait, turn] of [[7, 0], [0, null]] as const) {
    cloth.step(1 / 60, gait, turn);
    const releasing: number = mesh.getVertexPosition(0, point).z;
    cloth.step(0.06, gait, turn);
    const running: number = mesh.getVertexPosition(0, point).z;
    assert.ok(running < resting && running > -0.1);
    assert.ok(releasing < resting && releasing > running);
    cloth.step(0.08);
    const settling: number = mesh.getVertexPosition(0, point).z;
    assert.ok(settling > running && settling < resting);
    cloth.step(0.08);
    assert.ok(Math.abs(mesh.getVertexPosition(0, point).z - resting) < TOLERANCE);
  }
  cloth.dispose();
});

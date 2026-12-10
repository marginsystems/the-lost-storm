import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { createMageCloth } from './mage-cloth.ts';

const FIXTURE = {
  fabricZ: -0.25,
  legBackZ: -0.4,
  yaw: 1.3,
  tolerance: 0.00001,
  morphSide: 0.4,
} as const;

interface CoatFixture {
  readonly root: Group;
  readonly mesh: SkinnedMesh;
  readonly shin: Bone;
}

function coatFixture(): CoatFixture {
  const root: Group = new Group();
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([
    0, 0.4, FIXTURE.fabricZ,
    0.015, 0.35, FIXTURE.fabricZ,
    0, 0.9, 0,
  ], 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  geometry.setIndex([0, 1, 2]);
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [new Float32BufferAttribute([
    FIXTURE.morphSide, 0, 0,
    FIXTURE.morphSide, 0, 0,
    0, 0, 0,
  ], 3)];
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  mesh.name = 'outfit';
  const panel: Bone = new Bone();
  panel.name = 'DEF-skirt_back_chain_al001';
  const shin: Bone = new Bone();
  shin.name = 'DEF-shinL';
  shin.position.set(0, 0.6, 0);
  const boot: Bone = new Bone();
  boot.name = 'DEF-footL';
  boot.position.set(0, -0.4, 0);
  shin.add(boot);
  root.add(mesh, panel, shin);
  root.updateMatrixWorld(true);
  mesh.bind(new Skeleton([panel, shin, boot]));
  return { root, mesh, shin };
}

void test('an animated leg travelling behind a Mage panel keeps the fabric on the outside through a turn', (): void => {
  const { root, mesh, shin } = coatFixture();
  const geometry: BufferGeometry = mesh.geometry;
  const cloth = createMageCloth(root, false);
  assert.ok(cloth !== null);
  cloth.step();
  const surface: Vector3 = new Vector3();
  assert.ok(Math.abs(mesh.getVertexPosition(0, surface).z - FIXTURE.fabricZ) < FIXTURE.tolerance);
  root.rotation.y = FIXTURE.yaw;
  shin.position.z = FIXTURE.legBackZ;
  root.updateMatrixWorld(true);
  cloth.step();
  assert.ok(mesh.getVertexPosition(0, surface).z < FIXTURE.legBackZ);
  assert.ok(mesh.getVertexPosition(1, surface).z < FIXTURE.legBackZ);
  assert.equal(mesh.geometry.getAttribute('position').getZ(2), 0);
  assert.equal(geometry.getAttribute('position').getZ(0), FIXTURE.fabricZ);

  cloth.dispose();
  assert.equal(mesh.geometry, geometry);
});

void test('a changed coat morph updates the collision surface and its shared shadow', (): void => {
  const { root, mesh, shin } = coatFixture();
  const cloth = createMageCloth(root, true);
  const weights: number[] | undefined = mesh.morphTargetInfluences;
  assert.ok(cloth !== null && cloth.shadow !== null && weights !== undefined);
  assert.equal(cloth.shadow.morphTargetInfluences, weights);
  const surface: Vector3 = new Vector3();
  const shadow: Vector3 = new Vector3();
  shin.position.z = FIXTURE.legBackZ;
  root.updateMatrixWorld(true);
  cloth.step();
  assert.ok(mesh.getVertexPosition(0, surface).z < FIXTURE.legBackZ);

  weights[0] = 1;
  cloth.step();
  assert.ok(Math.abs(mesh.getVertexPosition(0, surface).z - FIXTURE.fabricZ) < FIXTURE.tolerance);
  assert.ok(cloth.shadow.getVertexPosition(0, shadow).distanceTo(surface) < FIXTURE.tolerance);

  weights[0] = 0;
  cloth.step();
  assert.ok(mesh.getVertexPosition(0, surface).z < FIXTURE.legBackZ);
  assert.ok(cloth.shadow.getVertexPosition(0, shadow).distanceTo(surface) < FIXTURE.tolerance);
  cloth.dispose();
});

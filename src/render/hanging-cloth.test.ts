import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, type Object3D, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { loadContent } from '../../sim/content/content.ts';
import type { RigCloth, RigDef } from '../../sim/content/rig-types.ts';
import { must } from '../../test/support.ts';
import { hangPanels, panelBone } from './cloth-panels.ts';
import { createHangingCloth, HANGING_CLOTH, type HangingCloth } from './hanging-cloth.ts';

const DT: number = 1 / 60;
const HIPS: number = 1.2;
const LONG: number = 180;
const CLOTH: RigCloth = {
  panels: [{ bone: 'pelvis', from: [-0.12, 0.4, 0.1], to: [0.12, 1.2, 0.2], rows: 4 }],
  hang: { stiffness: 1, tipStiffness: 1, damping: 2, drag: 2, gravity: 1, wind: 0, radius: 0.02, maxAngleDegrees: 150 },
  colliders: [],
};
const plain: RigDef = must(loadContent().rigs.get('unfinished_taker'), 'the first enemy');
const def: RigDef = { ...plain, cloth: CLOTH };

interface Clad {
  readonly model: Group;
  readonly pelvis: Bone;
  readonly mesh: SkinnedMesh;
  readonly cloth: HangingCloth;
}

const ROWS: number = 9;
const POINTS: readonly (readonly [number, number, number])[] = Array.from({ length: ROWS }, (_none: unknown, row: number): readonly [number, number, number][] => [[-0.1, 1.19 - row * 0.0987, 0.15], [0.1, 1.19 - row * 0.0987, 0.15]]).flat();

function clad(): Clad {
  const model: Group = new Group();
  const pelvis: Bone = new Bone();
  pelvis.name = 'pelvis';
  pelvis.position.set(0, HIPS, 0);
  model.add(pelvis);
  model.updateMatrixWorld(true);
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(POINTS.flat(), 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(POINTS.flatMap((): number[] => [0, 0, 0, 0]), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(POINTS.flatMap((): number[] => [1, 0, 0, 0]), 4));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  model.add(mesh);
  mesh.bind(new Skeleton([pelvis]));
  hangPanels(model, CLOTH);
  return { model, pelvis, mesh, cloth: must(createHangingCloth({ def, model, root: model }), 'cloth') };
}

function hem({ model, mesh }: Clad): Vector3 {
  model.updateMatrixWorld(true);
  return mesh.localToWorld(mesh.getVertexPosition(POINTS.length - 1, new Vector3()));
}

function turnOf(root: Object3D, side: number, row: number): number[] {
  return must(root.getObjectByName(panelBone(0, side, row)), 'joint').quaternion.toArray();
}

function wait(body: Clad, frames: number, deadTime: number = 0, seen: boolean = true, floor: number = 0): void {
  for (let frame: number = 0; frame < frames; frame += 1) body.cloth.step(DT, deadTime, { seen, floor });
}

void test('a rig with no cloth is left as it is', (): void => {
  assert.equal(createHangingCloth({ def: plain, model: new Group(), root: new Group() }), null);
});

void test('cloth hangs straight down from hips that lean, instead of tipping over with them', (): void => {
  const body: Clad = clad();
  wait(body, 1);
  body.pelvis.rotation.x = 0.9;
  const tipped: number = hem(body).z;
  wait(body, LONG);
  assert.ok(tipped < -0.4, `the stiff panel reaches ${tipped}`);
  assert.ok(Math.abs(hem(body).z) < 0.25, `the hem hangs at ${hem(body).z}`);
});

void test('cloth trails behind a body that runs', (): void => {
  const body: Clad = clad();
  wait(body, LONG);
  const still: number = hem(body).z - body.model.position.z;
  for (let frame: number = 0; frame < LONG; frame += 1) {
    body.model.position.z += 3.6 * DT;
    wait(body, 1);
  }
  assert.ok(hem(body).z - body.model.position.z < still - 0.15);
});

void test('cloth comes to lie on the floor under a body that sank to it', (): void => {
  const body: Clad = clad();
  wait(body, 1);
  body.pelvis.position.y = 0.2;
  body.pelvis.rotation.x = 0.6;
  wait(body, LONG, 0, true, 0);
  assert.ok(hem(body).y > -0.05, `the hem is at ${hem(body).y}`);
});

void test('a body still down in the floor has its cloth down there with it, and brings it up', (): void => {
  const body: Clad = clad();
  body.model.position.y = -2.4;
  wait(body, LONG);
  assert.ok(hem(body).y < -1.8, `the hem is at ${hem(body).y}`);
  for (let frame: number = 0; frame < LONG; frame += 1) {
    body.model.position.y += 2.4 / LONG;
    wait(body, 1);
  }
  wait(body, LONG);
  assert.ok(Math.abs(hem(body).y - 0.4) < 0.2, `the hem hangs at ${hem(body).y}`);
});

void test('a second body of the same kind hangs just as the first does', (): void => {
  const first: Clad = clad();
  const model: Object3D = cloneSkinned(first.model);
  const root: Group = new Group();
  root.add(model);
  const second: HangingCloth = must(createHangingCloth({ def, model, root }), 'cloth');
  first.pelvis.rotation.x = 0.7;
  must(model.getObjectByName('pelvis'), 'pelvis').rotation.x = 0.7;
  wait(first, LONG);
  for (let frame: number = 0; frame < LONG; frame += 1) second.step(DT, 0, { seen: true, floor: 0 });
  turnOf(model, 1, 2).forEach((part: number, index: number): void => assert.ok(Math.abs(part - (turnOf(first.model, 1, 2)[index] ?? NaN)) < 0.02));
});

void test('cloth out of sight, and cloth on a body long dead, is not worked out', (): void => {
  const body: Clad = clad();
  wait(body, 1);
  const before: number[] = turnOf(body.model, 0, 0);
  body.pelvis.rotation.x = 0.9;
  wait(body, LONG, 0, false);
  wait(body, LONG, HANGING_CLOTH.liesStill + 1);
  assert.deepEqual(turnOf(body.model, 0, 0), before);
});

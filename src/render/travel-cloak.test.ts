import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, type Mesh, Vector3 } from 'three';
import { isMesh } from './rest-looks.ts';
import { CLOAK_SOURCE, travelCloak, type TravelCloak } from './travel-cloak.ts';

interface Fitting {
  root: Group;
  model: Group;
  cloak: TravelCloak;
  mesh: Mesh;
  readonly hem: () => Vector3;
  readonly at: (i: number) => Vector3;
}

function dressed(captain: boolean = false): Fitting {
  const root = new Group();
  const model = new Group();
  root.add(model);
  const joint = (name: string, x: number, y: number): void => {
    const bone = new Bone();
    bone.name = name;
    bone.position.set(x, y, 0);
    model.add(bone);
  };
  joint('pelvis', 0, 0.92);
  joint('upperarm_l', 0.22, 1.44);
  joint('upperarm_r', -0.22, 1.44);
  const cloak = travelCloak(root, model, CLOAK_SOURCE.clone(), captain);
  assert.ok(cloak);
  assert.equal(root.children.length, 1);
  cloak.equip(true);
  const mesh = root.getObjectByName('Travel cloak');
  assert.ok(mesh !== undefined && isMesh(mesh));
  const points = mesh.geometry.getAttribute('position');
  const at = (i: number): Vector3 => new Vector3(points.getX(i), points.getY(i), points.getZ(i));
  const hem = (): Vector3 => at(points.count - 1);
  return { root, model, cloak, mesh, hem, at };
}

void test('cloth stays behind the shoulders as the hem follows velocity and comes to rest', (): void => {
  for (const fps of [30, 60, 120]) {
    const { root, cloak, hem, at } = dressed();
    const corner: Vector3 = at(0);
    const rest: Vector3 = hem();
    assert.ok(corner.z < 0 && rest.z < 0);
    for (let i: number = 0; i < fps; i++) {
      root.position.z += 6 / fps;
      cloak.step(1 / fps);
    }
    assert.ok(hem().z < rest.z - 0.3 && hem().y > rest.y + 0.1);
    assert.ok(corner.distanceTo(at(0)) < 0.03);
    for (let i: number = 0; i < fps; i++) cloak.step(1 / fps);
    assert.ok(hem().distanceTo(rest) < 0.12);
  }
});

void test('the low roll clears the ground and changing zones releases the previous direction', (): void => {
  const { root, model, cloak, hem, mesh } = dressed(true);
  const rest: Vector3 = hem();
  for (let i: number = 0; i < 60; i++) {
    model.rotation.x = (i + 1) * Math.PI / 30;
    cloak.step(1 / 60);
    mesh.geometry.computeBoundingBox();
    assert.ok(mesh.geometry.boundingBox !== null && mesh.geometry.boundingBox.min.y >= 0);
  }
  root.position.set(250, 17, -90);
  root.rotation.y = Math.PI;
  cloak.step(1 / 60);
  assert.ok(hem().distanceTo(rest) < 0.12);
  cloak.equip(false);
  assert.equal(mesh.parent, null);
  cloak.equip(true);
  assert.equal(mesh.parent, root);
  cloak.dispose();
  assert.equal(mesh.parent, null);
});

void test('a hidden cloak rests and a nearby pooled captain takes the new pose without trailing the old one', (): void => {
  const { root, cloak, hem } = dressed(true);
  const parent = new Group();
  parent.add(root);
  const rest = hem();
  const run = (): void => {
    for (let i: number = 0; i < 22; i++) {
      root.position.z += 0.1;
      cloak.step(1 / 60);
    }
  };
  run();
  const stretched = hem();
  assert.ok(stretched.distanceTo(rest) > 0.3);
  root.visible = false;
  root.position.z += 0.4;
  cloak.step(1 / 60);
  assert.deepEqual(hem(), stretched);
  root.visible = true;
  cloak.step(1 / 60);
  assert.ok(hem().distanceTo(rest) < 0.12);
  run();
  root.removeFromParent();
  root.position.z += 0.1;
  root.rotation.y = Math.PI;
  parent.add(root);
  cloak.step(0);
  assert.ok(hem().distanceTo(rest) < 1e-5);
  cloak.dispose();
});

void test('missing shoulders leave other skeletons alone', (): void => {
  assert.equal(travelCloak(new Group(), new Group(), CLOAK_SOURCE.clone(), false), null);
});

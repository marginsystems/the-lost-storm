import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, type Matrix4, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { createFloorRest, FLOOR_REST, type FloorRest, floorBody } from './floor-rest.ts';

const DT: number = 1 / 60;
const SIZE: number = 1;
const GIRTH: number = 0.12;
const ROUND: number = 8;
const EASED: number = 60;
const def: RigDef = must(loadContent().rigs.get('unfinished_taker'), 'the first enemy');

interface Fallen {
  readonly root: Group;
  readonly bones: ReadonlyMap<string, Bone>;
  readonly mesh: SkinnedMesh;
}

const SPOTS: readonly (readonly [string, string | null, number, number, number])[] = [
  ['pelvis', null, 0, 0.2, 0],
  ['spine_01', 'pelvis', 0, 0, 0.3],
  ['Head', 'spine_01', 0, 0, 0.3],
  ['upperarm_l', 'spine_01', 0.2, 0, 0],
  ['lowerarm_l', 'upperarm_l', 0.3, -0.05, 0],
  ['hand_l', 'lowerarm_l', 0.3, -0.05, 0],
  ['thigh_l', 'pelvis', 0.1, 0, -0.1],
  ['calf_l', 'thigh_l', 0, -0.1, -0.4],
  ['foot_l', 'calf_l', 0, -0.1, -0.4],
];

function fallenAt(height: number, footRise: number = 0): Fallen {
  const root: Group = new Group();
  const bones: Map<string, Bone> = new Map<string, Bone>();
  for (const [name, above, x, y, z] of SPOTS) {
    const bone: Bone = new Bone();
    bone.name = name;
    bone.position.set(x, above === null ? height : y + (name === 'foot_l' ? footRise : 0), z);
    (above === null ? root : must(bones.get(above), above)).add(bone);
    bones.set(name, bone);
  }
  root.updateMatrixWorld(true);
  const list: readonly Bone[] = [...bones.values()];
  const points: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  list.forEach((bone: Bone, index: number): void => {
    const middle: Vector3 = bone.getWorldPosition(new Vector3());
    for (let step: number = 0; step < ROUND; step++) {
      const angle: number = (step / ROUND) * Math.PI * 2;
      points.push(middle.x, middle.y + Math.cos(angle) * GIRTH, middle.z + Math.sin(angle) * GIRTH);
      joints.push(index, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
  });
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  root.add(mesh);
  mesh.bind(new Skeleton([...list]));
  return { root, bones, mesh };
}

function lowestSkin(body: Fallen): number {
  body.root.updateMatrixWorld(true);
  const at: Vector3 = new Vector3();
  let low: number = Infinity;
  for (let index: number = 0; index < body.mesh.geometry.getAttribute('position').count; index++) low = Math.min(low, body.mesh.localToWorld(body.mesh.getVertexPosition(index, at)).y);
  return low;
}

function pressed(body: Fallen, rest: FloorRest, frames: number, share: number = 1): void {
  for (let frame: number = 0; frame < frames; frame++) {
    body.root.position.y = 0;
    rest.apply(DT, 0, share, SIZE);
  }
}

function turns(body: Fallen): number[][] {
  return [...body.bones.values()].map((bone: Bone): number[] => bone.quaternion.toArray());
}

void test('a body that ends in the floor comes to lie on it, arms and legs with it', (): void => {
  const body: Fallen = fallenAt(0.05);
  assert.ok(lowestSkin(body) < -0.2, `starts at ${lowestSkin(body)}`);
  pressed(body, createFloorRest(body.root, floorBody(body.root, def)), EASED);
  assert.ok(lowestSkin(body) > -FLOOR_REST.give - 0.01, `ends at ${lowestSkin(body)}`);
  assert.ok(lowestSkin(body) < 0.01, `floats at ${lowestSkin(body)}`);
});

void test('a leg left hanging in the air comes down to the floor', (): void => {
  const body: Fallen = fallenAt(0.42);
  const foot: Bone = must(body.bones.get('foot_l'), 'foot');
  body.root.updateMatrixWorld(true);
  const before: number = foot.getWorldPosition(new Vector3()).y;
  pressed(body, createFloorRest(body.root, floorBody(body.root, def)), EASED);
  body.root.updateMatrixWorld(true);
  const after: number = foot.getWorldPosition(new Vector3()).y;
  assert.ok(after < before - 0.05, `${after} against ${before}`);
  assert.ok(lowestSkin(body) > -FLOOR_REST.give - 0.01);
});

void test('a knee lifted out of the floor does not leave its foot up in the air', (): void => {
  const body: Fallen = fallenAt(0.05, 0.2);
  const foot: Bone = must(body.bones.get('foot_l'), 'foot');
  pressed(body, createFloorRest(body.root, floorBody(body.root, def)), EASED);
  body.root.updateMatrixWorld(true);
  const sole: number = foot.getWorldPosition(new Vector3()).y - GIRTH;
  assert.ok(sole < 0.1, `the sole hangs at ${sole}`);
});

void test('the body eases onto the floor instead of jumping there in one frame', (): void => {
  const body: Fallen = fallenAt(0.05);
  const rest: FloorRest = createFloorRest(body.root, floorBody(body.root, def));
  const lows: number[] = [lowestSkin(body)];
  for (let frame: number = 0; frame < EASED; frame++) {
    pressed(body, rest, 1);
    lows.push(lowestSkin(body));
  }
  const whole: number = must(lows.at(-1), 'end') - must(lows[0], 'start');
  const most: number = Math.max(...lows.slice(1).map((low: number, index: number): number => Math.abs(low - must(lows[index], 'low'))));
  assert.ok(most < whole * 0.6, `${most} of ${whole} in one frame`);
});

void test('a settled body keeps its height while its pose stands still', (): void => {
  const body: Fallen = fallenAt(0.05);
  const rest: FloorRest = createFloorRest(body.root, floorBody(body.root, def));
  pressed(body, rest, EASED);
  const lying: number = body.root.position.y;
  assert.ok(lying > 0);
  body.root.position.y = -0.5;
  rest.hold();
  assert.ok(Math.abs(body.root.position.y - (lying - 0.5)) < 1e-9);
});

void test('a body that gets up again has every joint back where it was', (): void => {
  const body: Fallen = fallenAt(0.05);
  const before: number[][] = turns(body);
  const rest: FloorRest = createFloorRest(body.root, floorBody(body.root, def));
  pressed(body, rest, EASED);
  assert.notDeepEqual(turns(body), before);
  rest.undo();
  assert.deepEqual(turns(body), before);
  body.root.position.y = 0;
  rest.hold();
  assert.equal(body.root.position.y, 0);
});

void test('the lift follows the body when the floor and the body sink together', (): void => {
  const body: Fallen = fallenAt(0.05);
  const rest: FloorRest = createFloorRest(body.root, floorBody(body.root, def));
  pressed(body, rest, EASED);
  const pose: number[][] = turns(body);
  for (let frame: number = 0; frame < EASED; frame++) {
    body.root.position.y = -0.3;
    rest.apply(DT, -0.3, 1, SIZE);
  }
  turns(body).forEach((turn: number[], index: number): void => turn.forEach((value: number, slot: number): void => assert.ok(Math.abs(value - must(pose[index]?.[slot], 'turn')) < 1e-3)));
});

void test('a hero, whose clips were made for the body, is left alone', (): void => {
  const hero: RigDef = must(loadContent().rigs.get('hero_man'), 'hero');
  const body: Fallen = fallenAt(0.05);
  const before: Matrix4 = body.root.matrixWorld.clone();
  const pose: number[][] = turns(body);
  pressed(body, createFloorRest(body.root, floorBody(body.root, hero)), EASED);
  body.root.updateMatrixWorld(true);
  assert.deepEqual(turns(body), pose);
  assert.ok(body.root.matrixWorld.equals(before));
});

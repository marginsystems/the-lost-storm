import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Bone, Group, Vector3 } from 'three';
import { bodyJoints, spineLie, struckJoints } from './body-joints.ts';
import { type BodyRecoil, createBodyRecoil } from './body-recoil.ts';

const DT: number = 1 / 60;
const FLEX: Readonly<Record<string, readonly string[]>> = { head: ['Head'], torso: ['Shoulders', 'Neck'], arms: ['Tail'] };

interface Beast {
  readonly root: Group;
  readonly head: Object3D;
  readonly tip: Object3D;
  readonly recoil: BodyRecoil;
}

function bone(parent: Object3D, name: string, y: number, z: number): Bone {
  const child: Bone = new Bone();
  child.name = name;
  child.position.set(0, y, z);
  parent.add(child);
  return child;
}

function beast(yaw: number): Beast {
  const root: Group = new Group();
  const body: Bone = bone(root, 'Body', 1, 0);
  const head: Bone = bone(bone(bone(body, 'Shoulders', 0.2, 0.3), 'Neck', 0, 0.4), 'Head', 0, 0.5);
  const nose: Bone = bone(head, 'Nose', 0, 0.4);
  const tip: Bone = bone(bone(body, 'Tail', 0.1, -0.6), 'TailTip', 0, -1);
  const recoil: BodyRecoil = createBodyRecoil(struckJoints(root, FLEX, bodyJoints(root, {})));
  root.rotation.y = yaw;
  return { root, head: nose, tip, recoil };
}

function at(root: Object3D, part: Object3D): Vector3 {
  root.updateMatrixWorld(true);
  return part.getWorldPosition(new Vector3());
}

void test('a spine that lies along the ground is told from one that stands', (): void => {
  const { root } = beast(0);
  assert.equal(spineLie(bodyJoints(root, FLEX)), 1);
  const upright: Group = new Group();
  bone(bone(bone(upright, 'Shoulders', 1, 0), 'Neck', 0.4, 0), 'Head', 0.4, 0.05);
  assert.equal(spineLie(bodyJoints(upright, FLEX)), 0);
  assert.equal(struckJoints(root, undefined, bodyJoints(root, {})).lie, 0);
});

void test('a beast struck from the side is thrown away from the blow at the front, and its tail is left behind', (): void => {
  for (const yaw of [0, 0.9, Math.PI, -2.1]) {
    for (const side of [1, -1]) {
      const { root, head, tip, recoil } = beast(yaw);
      const [x, z]: readonly [number, number] = [Math.cos(yaw) * side, -Math.sin(yaw) * side];
      const [nose, tail]: readonly [Vector3, Vector3] = [at(root, head), at(root, tip)];
      recoil.strike({ x, z, strength: 1 });
      recoil.step(DT);
      recoil.apply(yaw);
      const thrown: Vector3 = at(root, head).sub(nose);
      const left: Vector3 = at(root, tip).sub(tail);
      assert.ok(thrown.x * x + thrown.z * z > 0.05, `front at ${yaw}`);
      assert.ok(left.x * x + left.z * z < -0.02, `tail at ${yaw}`);
    }
  }
});

void test('a beast struck in the face rears up, and is back in its own pose when the blow has worn off', (): void => {
  const { root, head, recoil } = beast(0.6);
  const before: Vector3 = at(root, head);
  recoil.strike({ x: -Math.sin(0.6), z: -Math.cos(0.6), strength: 1 });
  recoil.step(DT);
  recoil.apply(0.6);
  assert.ok(at(root, head).y > before.y + 0.05);
  for (let time: number = 0; time < 3; time += DT) {
    recoil.step(DT);
    recoil.apply(0.6);
  }
  recoil.restore();
  assert.ok(at(root, head).distanceTo(before) < 0.005);
});

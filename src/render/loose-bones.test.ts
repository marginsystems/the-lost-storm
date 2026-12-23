import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, Vector3 } from 'three';
import type { LooseBone } from '../../sim/content/loose-bones.ts';
import { BONE_THROW } from './bone-throw.ts';
import { createBoneHeap } from './loose-bones.ts';
import type { BoneHeap } from './loose-bones.ts';

const FRAME: number = 1 / 60;
const LOOSE: readonly LooseBone[] = [
  { joint: 'hips', from: [0, 0, 0], to: [0, 0.5, 0], thick: 0.1 },
  { joint: 'arm.L', from: [0, 0, 0], to: [0, 0.3, 0], thick: 0.03 },
];

interface Doll {
  readonly root: Group;
  readonly hips: Bone;
  readonly arm: Bone;
  readonly sword: Group;
}

function doll(): Doll {
  const [root, hips, arm, sword]: readonly [Group, Bone, Bone, Group] = [new Group(), new Bone(), new Bone(), new Group()];
  hips.name = 'hips';
  arm.name = 'armL';
  hips.position.y = 1;
  arm.position.set(0.3, 0.5, 0);
  sword.position.y = 0.3;
  root.add(hips);
  hips.add(arm);
  arm.add(sword);
  return { root, hips, arm, sword };
}

function at(object: Bone | Group): Vector3 {
  return object.getWorldPosition(new Vector3());
}

function heapOf({ root, sword }: Doll): BoneHeap {
  return createBoneHeap(root, LOOSE, [sword], 0, { x: 1, z: 0, strength: 0.6 }, (): number => 0.7);
}

void test('the bones start where the body held them and end on the floor, the arm no longer on its shoulder', (): void => {
  const body: Doll = doll();
  const heap: BoneHeap = heapOf(body);
  heap.step(0, 0, 0);
  assert.ok(at(body.hips).distanceTo(new Vector3(0, 1, 0)) < 0.001);
  assert.ok(at(body.arm).distanceTo(new Vector3(0.3, 1.5, 0)) < 0.001);
  for (let frame: number = 0; frame < 180; frame += 1) {
    heap.undo();
    heap.step(FRAME, 0, 0);
  }
  assert.ok(at(body.hips).y < 0.3, String(at(body.hips).y));
  assert.ok(at(body.arm).y < 0.1, String(at(body.arm).y));
});

void test('the pose under the heap is given back untouched, and a weapon stays where its own fall put it', (): void => {
  const body: Doll = doll();
  const heap: BoneHeap = heapOf(body);
  const held: Vector3 = at(body.sword);
  heap.step(FRAME, 0, 0);
  heap.undo();
  heap.step(FRAME, 0, 0);
  assert.ok(at(body.sword).distanceTo(held) < 0.001);
  heap.undo();
  assert.deepEqual(body.arm.position.toArray(), [0.3, 0.5, 0]);
  assert.deepEqual(body.sword.position.toArray(), [0, 0.3, 0]);
});

void test('a heap at rest sinks with its body', (): void => {
  const body: Doll = doll();
  const heap: BoneHeap = heapOf(body);
  heap.step(BONE_THROW.longest, 0, 0);
  const lying: number = at(body.arm).y;
  heap.undo();
  body.root.position.y = -0.4;
  heap.step(FRAME, 0, 0.4);
  assert.ok(Math.abs(at(body.arm).y - lying + 0.4) < 0.001);
});

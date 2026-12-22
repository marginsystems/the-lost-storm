import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document } from '@gltf-transform/core';
import type { Accessor, Buffer as GltfBuffer, Node, Primitive } from '@gltf-transform/core';
import { must } from '../test/support.ts';
import { fillMageHair, freeFrontLocks, frontShare, hairVolume, packWeights } from './mage-hair-shape.ts';

type Point = readonly [x: number, y: number, z: number];

const CROWN: Point = [0, 1.51, -0.05];
const BACK: Point = [0.05, 1.22, -0.16];
const FRINGE_TIP: Point = [0.02, 1.34, 0.08];
const HEADBAND: Point = [0.08, 1.41, -0.05];
const SIDE_LOCK_TIP: Point = [0.075, 1.27, 0.02];

function hairModel(points: readonly Point[]): { readonly document: Document; readonly part: Primitive; readonly helm: Accessor } {
  const document: Document = new Document();
  const buffer: GltfBuffer = document.createBuffer();
  const vectors = (rows: readonly Point[]): Accessor => document.createAccessor().setType('VEC3').setArray(new Float32Array(rows.flat())).setBuffer(buffer);
  const helm: Accessor = vectors(points.map((): Point => [0, 0, -0.01]));
  const part: Primitive = document.createPrimitive()
    .setAttribute('POSITION', vectors(points))
    .setAttribute('JOINTS_0', document.createAccessor().setType('VEC4').setArray(new Uint8Array(points.flatMap((): number[] => [0, 0, 0, 0]))).setBuffer(buffer))
    .setAttribute('WEIGHTS_0', document.createAccessor().setType('VEC4').setNormalized(true).setArray(new Uint8Array(points.flatMap((): number[] => [255, 0, 0, 0]))).setBuffer(buffer))
    .addTarget(document.createPrimitiveTarget().setAttribute('POSITION', helm));
  document.createMesh('hair').setExtras({ targetNames: ['MageHairHelm'] }).addPrimitive(part);
  const head: Node = document.createNode('DEF-spine.006').setTranslation([0, 1.3, 0]);
  const inverse: Accessor = document.createAccessor().setType('MAT4').setArray(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1.3, 0, 1])).setBuffer(buffer);
  document.createSkin().addJoint(head).setInverseBindMatrices(inverse);
  return { document, part, helm };
}

void test('volume lifts the crown and widens the back, and leaves the fringe and the headband line where they were', (): void => {
  assert.ok(hairVolume(CROWN)[1] > 0.008);
  const back: Point = hairVolume(BACK);
  assert.ok(back[0] > 0 && back[2] < 0);
  assert.ok(Math.hypot(...hairVolume(FRINGE_TIP)) < 0.0005);
  const band: Point = hairVolume(HEADBAND);
  assert.ok(Math.hypot(band[0], band[2]) < 0.0005);
});

void test('filling the hair keeps the shape under a helmet and runs once', (): void => {
  const { document, part, helm } = hairModel([CROWN, BACK, FRINGE_TIP]);
  const positions: Accessor = must(part.getAttribute('POSITION'), 'positions');
  fillMageHair(document);
  const once: number[] = positions.getElement(1, []);
  const under: number[] = helm.getElement(1, []);
  const covered: number[] = once.map((value: number, axis: number): number => value + (under[axis] ?? 0));
  [BACK[0], BACK[1], BACK[2] - 0.01].forEach((value: number, axis: number): void => assert.ok(Math.abs((covered[axis] ?? 9) - value) < 1e-6));
  fillMageHair(document);
  assert.deepEqual(positions.getElement(1, []), once);
});

void test('the side locks hang from the front bones and the scalp stays on the head', (): void => {
  const [root, tip] = frontShare(SIDE_LOCK_TIP);
  assert.ok(root + tip > 0.95 && tip > root);
  assert.deepEqual(frontShare(CROWN), [0, 0]);
  assert.deepEqual(frontShare([0, 1.33, 0.08]), [0, 0]);
  for (let y: number = 1.25; y < 1.45; y += 0.01) {
    const share: number = frontShare([0.07, y, 0.02]).reduce((sum: number, part: number): number => sum + part, 0);
    assert.ok(share >= 0 && share <= 1);
  }
});

void test('the front bones join the skin once, bind where they stand and take weight from the head on their own side', (): void => {
  const { document, part } = hairModel([CROWN, SIDE_LOCK_TIP, [-SIDE_LOCK_TIP[0], SIDE_LOCK_TIP[1], SIDE_LOCK_TIP[2]]]);
  freeFrontLocks(document);
  freeFrontLocks(document);
  const skin = must(document.getRoot().listSkins()[0], 'skin');
  const names: string[] = skin.listJoints().map((joint: Node): string => joint.getName());
  assert.deepEqual(names, ['DEF-spine.006', 'DEF-hair_front.L.001', 'DEF-hair_front.L.002', 'DEF-hair_front.R.001', 'DEF-hair_front.R.002']);
  const inverses: Accessor = must(skin.getInverseBindMatrices(), 'inverse binds');
  assert.equal(inverses.getCount(), names.length);
  skin.listJoints().forEach((joint: Node, index: number): void => {
    const world: readonly number[] = joint.getWorldTranslation();
    const inverse: number[] = inverses.getElement(index, []);
    for (let axis: number = 0; axis < 3; axis += 1) assert.ok(Math.abs((world[axis] ?? 9) + (inverse[12 + axis] ?? 9)) < 1e-5, joint.getName());
  });
  const jointsOf = (vertex: number): string[] => {
    const weights: number[] = must(part.getAttribute('WEIGHTS_0'), 'weights').getElement(vertex, []);
    return must(part.getAttribute('JOINTS_0'), 'joints').getElement(vertex, []).filter((_: number, slot: number): boolean => (weights[slot] ?? 0) > 0.1).map((joint: number): string => names[joint] ?? '');
  };
  assert.deepEqual(jointsOf(0), ['DEF-spine.006']);
  assert.ok(jointsOf(1).every((name: string): boolean => name.startsWith('DEF-hair_front.L')));
  assert.ok(jointsOf(2).every((name: string): boolean => name.startsWith('DEF-hair_front.R')));
});

void test('packed weights keep the four strongest joints and add up to one', (): void => {
  const packed = packWeights(new Map<number, number>([[7, 0.05], [1, 0.4], [2, 0.3], [3, 0.2], [4, 0.1]]));
  assert.deepEqual(packed.map(([joint]: readonly [number, number]): number => joint), [1, 2, 3, 4]);
  assert.ok(Math.abs(packed.reduce((sum: number, [, weight]: readonly [number, number]): number => sum + weight, 0) - 1) < 1e-9);
  assert.throws((): unknown => packWeights(new Map<number, number>()), /Unweighted/);
});

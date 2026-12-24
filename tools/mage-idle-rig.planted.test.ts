import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document, type AnimationSampler, type Node } from '@gltf-transform/core';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { must } from '../test/support.ts';
import { clipLocals, plantedOn, readSkeleton, worldsOf, type BodyBase, type Local, type Locals, type Posed, type Side, type Skeleton, type Step, type Worlds } from './mage-idle-rig.ts';

const BONE = { thigh: 0.36, shin: 0.4 } as const;
const SIDES: readonly (readonly [Side, number])[] = [['L', 0.08], ['R', -0.08]];
const NEAR: number = 1e-5;

const PLACES: readonly (readonly [string, string, readonly [number, number, number]])[] = [
  ['thigh', 'spine', [1, 0, 0]], ['thigh.001', 'thigh', [0, -BONE.thigh / 2, 0]], ['shin', 'thigh', [0, -BONE.thigh, 0]],
  ['shin.001', 'shin', [0, -BONE.shin / 2, 0]], ['foot', 'shin', [0, -BONE.shin, 0]], ['toe', 'foot', [0, -0.04, 0.09]],
];

function jointName(part: string, side: Side): string {
  const [stem, half] = part.split('.');
  return `DEF-${stem ?? part}.${side}${half === undefined ? '' : `.${half}`}`;
}

const SKELETON: Skeleton = {
  joints: [
    { name: 'DEF-spine', parent: null, place: new Vector3(0, 0.8, 0) },
    ...SIDES.flatMap(([side, apart]) => PLACES.map(([part, parent, [x, y, z]]) => ({ name: jointName(part, side), parent: parent === 'spine' ? 'DEF-spine' : jointName(parent, side), place: new Vector3(x * apart, y, z) }))),
  ],
  nodes: new Map(),
};

const STANDING: Locals = new Map<string, Local>(SKELETON.joints.map(({ name, place }): [string, Local] => [name, { place: place.clone(), turn: new Quaternion() }]));
const BASE: BodyBase = { skeleton: SKELETON, locals: STANDING, worlds: worldsOf(SKELETON, STANDING), fingers: { L: STANDING, R: STANDING } };
const FEET: Readonly<Record<Side, Step>> = {
  L: { at: new Vector3(0.05, 0.0535, 0.01), turn: 0.1, knee: 0 },
  R: { at: new Vector3(-0.05, 0.0535, -0.03), turn: -0.1, knee: 0 },
};

function placed(worlds: Worlds, name: string): Vector3 {
  return new Vector3().setFromMatrixPosition(must(worlds.get(name), name));
}

void test('a stand is lowered onto two planted feet: the ankles go where they are asked and no bone is stretched', (): void => {
  const { worlds, reach }: Posed = plantedOn(BASE, STANDING, -0.02, FEET);
  assert.ok(reach > 0.9 && reach < 1, `a leg reaches ${reach} of its length`);
  assert.ok(Math.abs(placed(worlds, 'DEF-spine').y - 0.78) < NEAR);
  for (const [side] of SIDES) {
    const [hip, knee, ankle]: readonly Vector3[] = ['thigh', 'shin', 'foot'].map((part: string): Vector3 => placed(worlds, `DEF-${part}.${side}`));
    assert.ok(must(ankle, 'ankle').distanceTo(FEET[side].at) < NEAR, side);
    assert.ok(Math.abs(must(hip, 'hip').distanceTo(must(knee, 'knee')) - BONE.thigh) < NEAR && Math.abs(must(knee, 'knee').distanceTo(must(ankle, 'ankle')) - BONE.shin) < NEAR);
    assert.ok(must(knee, 'knee').z > must(hip, 'hip').clone().lerp(must(ankle, 'ankle'), 0.5).z, `the ${side} knee bends backwards`);
    const heading: Vector3 = placed(worlds, `DEF-toe.${side}`).sub(FEET[side].at);
    assert.ok(Math.abs(Math.atan2(heading.x, heading.z) - FEET[side].turn) < 1e-3, `the ${side} foot points elsewhere`);
  }
});

void test('a stand that is asked to reach too far says so', (): void => {
  assert.ok(plantedOn(BASE, STANDING, 0.4, FEET).reach > 1);
});

function yaw({ turn }: Local): number {
  return new Vector3(0, 0, 1).applyMatrix4(new Matrix4().makeRotationFromQuaternion(turn)).x;
}

function clipped(): Document {
  const document: Document = new Document();
  const spine: Node = document.createNode('DEF-spine').setTranslation([0, 1, 0]);
  document.createScene().addChild(spine);
  const input = document.createAccessor().setType('SCALAR').setArray(new Float32Array([0, 1, 3]));
  const quarter: Quaternion = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  const track = (type: 'VEC3' | 'VEC4', values: readonly number[]): AnimationSampler => document.createAnimationSampler().setInput(input).setOutput(document.createAccessor().setType(type).setArray(new Float32Array(values)));
  const [moves, turns] = [track('VEC3', [0, 1, 0, 0, 2, 0, 4, 2, 0]), track('VEC4', [0, 0, 0, 1, ...quarter.toArray(), ...quarter.toArray()])];
  document.createAnimation('sway').addSampler(moves).addSampler(turns)
    .addChannel(document.createAnimationChannel().setTargetNode(spine).setTargetPath('translation').setSampler(moves))
    .addChannel(document.createAnimationChannel().setTargetNode(spine).setTargetPath('rotation').setSampler(turns));
  return document;
}

void test('a clip is read between its keys, and holds its first and last key outside them', (): void => {
  const document: Document = clipped();
  const skeleton: Skeleton = readSkeleton(document);
  const at = (seconds: number): Local => must(clipLocals(document, skeleton, 'sway', seconds).get('DEF-spine'), 'spine');
  assert.ok(at(0.5).place.distanceTo(new Vector3(0, 1.5, 0)) < NEAR);
  assert.ok(Math.abs(yaw(at(0.5)) - Math.SQRT1_2) < 1e-3);
  assert.ok(at(2).place.distanceTo(new Vector3(2, 2, 0)) < NEAR);
  assert.ok(at(-1).place.distanceTo(new Vector3(0, 1, 0)) < NEAR && at(9).place.distanceTo(new Vector3(4, 2, 0)) < NEAR);
  assert.throws((): unknown => clipLocals(document, skeleton, 'jump'), /jump/);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document, type Node } from '@gltf-transform/core';
import { Quaternion, Vector3 } from 'three';
import { must } from '../test/support.ts';
import { bend, handTurn, localsOf, readSkeleton, strideBetween, worldsOf, type Bend, type Local, type Locals, type Posed, type Skeleton } from './mage-idle-rig.ts';

const NEAR: number = 1e-6;
const LEG: readonly [string, string | null, number][] = [['DEF-thigh', null, 0.8], ['DEF-shin', 'DEF-thigh', -0.34], ['DEF-foot', 'DEF-shin', -0.4], ['DEF-toe', 'DEF-foot', -0.05]];

const SKELETON: Skeleton = {
  joints: ['L', 'R'].flatMap((side: string): Skeleton['joints'][number][] => LEG.map(([name, parent, height]: readonly [string, string | null, number]) => ({ name: `${name}.${side}`, parent: parent === null ? null : `${parent}.${side}`, place: new Vector3(0, height, 0) }))),
  nodes: new Map(),
};

function turn(angle: number): Quaternion {
  return new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), angle);
}

function standing(ahead: number): Locals {
  const bendAt: number = 0.3;
  const places: ReadonlyMap<string, readonly [Vector3, Quaternion]> = new Map<string, readonly [Vector3, Quaternion]>([
    ['DEF-thigh', [new Vector3(0, 0.8, ahead), turn(-bendAt)]],
    ['DEF-shin', [new Vector3(0, -0.34, 0), turn(bendAt * 2)]],
    ['DEF-foot', [new Vector3(0, -0.4, 0), turn(-bendAt)]],
    ['DEF-toe', [new Vector3(0, -0.02, 0.09), turn(0)]],
  ]);
  return new Map<string, Local>(SKELETON.joints.map(({ name }): [string, Local] => {
    const [place, spin] = places.get(name.slice(0, -2)) ?? [new Vector3(), turn(0)];
    return [name, { place: place.clone(), turn: spin.clone() }];
  }));
}

void test('a bent limb reaches the asked point with both bones at their own length and the joint on the asked side', (): void => {
  const from: Vector3 = new Vector3(0, 1, 0);
  const to: Vector3 = new Vector3(0.1, 0.5, 0.1);
  const limb: Bend = bend(from, to, 0.34, 0.3, new Vector3(0, 0, 1), 1);
  assert.ok(limb.end.distanceTo(to) < NEAR);
  assert.ok(Math.abs(limb.middle.distanceTo(from) - 0.34) < NEAR);
  assert.ok(Math.abs(limb.middle.distanceTo(limb.end) - 0.3) < NEAR);
  assert.ok(limb.middle.z > 0.05);
});

void test('a point out of reach is reached for, not stretched to', (): void => {
  const limb: Bend = bend(new Vector3(), new Vector3(0, -5, 0), 0.34, 0.3, new Vector3(0, 0, 1), 0.98);
  assert.ok(Math.abs(limb.end.length() - 0.64 * 0.98) < NEAR);
});

void test('a hand turns its fingers and palm the asked way on both sides', (): void => {
  for (const side of ['L', 'R'] as const) {
    const spun: Quaternion = handTurn(side, new Vector3(0, 0, 2), new Vector3(0, -1, 0));
    assert.ok(new Vector3(0, 1, 0).applyQuaternion(spun).distanceTo(new Vector3(0, 0, 1)) < NEAR);
    assert.ok(new Vector3(side === 'L' ? 1 : -1, 0, 0).applyQuaternion(spun).distanceTo(new Vector3(0, -1, 0)) < NEAR);
  }
});

void test('joint positions survive the trip through world space', (): void => {
  const locals: Locals = standing(0.1);
  for (const [name, local] of localsOf(SKELETON, worldsOf(SKELETON, locals))) {
    assert.ok(local.place.distanceTo(locals.get(name)?.place ?? new Vector3(9)) < NEAR, name);
    assert.ok(local.turn.angleTo(locals.get(name)?.turn ?? new Quaternion(1, 0, 0, 0)) < 1e-3, name);
  }
});

function foot(posed: Posed, side: string): Vector3 {
  return new Vector3().setFromMatrixPosition(must(posed.worlds.get(`DEF-foot.${side}`), `the foot ${side}`));
}

void test('a step starts in one stand, ends in the other and carries only the foot that is asked to move', (): void => {
  const [from, to] = [standing(0), standing(0.1)];
  const at = (body: number, left: number, right: number, lift: number): Posed => strideBetween(SKELETON, from, to, { body, sway: new Vector3(), feet: { L: { share: left, lift }, R: { share: right, lift: 0 } } });
  const [begin, half, end] = [at(0, 0, 0, 0), at(0.2, 0.5, 0, 0.03), at(1, 1, 1, 0)];
  assert.ok(Math.abs(foot(half, 'L').y - foot(begin, 'L').y - 0.03) < NEAR);
  assert.ok(foot(half, 'R').distanceTo(foot(begin, 'R')) < NEAR);
  assert.ok(Math.abs(foot(end, 'L').z - foot(begin, 'L').z - 0.1) < NEAR);
  assert.ok(half.reach < 1);
});

function chain(...names: readonly string[]): Document {
  const document: Document = new Document();
  const nodes: readonly Node[] = names.map((name: string): Node => document.createNode(name));
  nodes.forEach((node: Node, index: number): void => {
    const child: Node | undefined = nodes[index + 1];
    if (child !== undefined) node.addChild(child);
  });
  const root: Node | undefined = nodes[0];
  if (root !== undefined) document.createScene().addChild(root);
  return document;
}

void test('the skeleton keeps each bone under its parent, and a helper between two bones is refused instead of being skipped', (): void => {
  const { joints } = readSkeleton(chain('Armature', 'DEF-spine', 'DEF-spine.001', 'tip'));
  assert.deepEqual(joints.map(({ name, parent }): readonly [string, string | null] => [name, parent]), [['DEF-spine', null], ['DEF-spine.001', 'DEF-spine']]);
  assert.throws((): unknown => readSkeleton(chain('Armature', 'DEF-spine', 'helper', 'DEF-spine.001')), /helper/);
});

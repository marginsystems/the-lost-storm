import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document } from '@gltf-transform/core';
import { Vector3 } from 'three';
import { must } from '../test/support.ts';
import { emptyPart, type ClothPart } from './mage-cloth-shape.ts';
import type { Fitted } from './mage-heels.ts';
import { fittedOn, normalsOn, SIDES, WORN_LEGS } from './mage-worn-legs.ts';
import type { Garment, Shares, Skinned } from './mage-worn-parts.ts';

const JOINTS: readonly string[] = ['low', 'high', 'right'];
const PART: ClothPart = { material: 'leather', positions: [0.05, 0.1, 0, 0.07, 0.1, 0, 0.05, 0.3, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], uvs: [0, 0, 1, 0, 0, 1], indices: [0, 1, 2] };

function on(at: Vector3): Shares {
  return new Map<string, number>([[at.x < 0 ? 'right' : at.y > 0.2 ? 'high' : 'low', 1]]);
}

function fitted(hold: Fitted['hold']): readonly Skinned[] {
  return fittedOn({ on }, (name: string): number => JOINTS.indexOf(name))({ part: PART, hold });
}

function firstJoints({ joints }: Skinned): readonly number[] {
  return joints.filter((_: number, slot: number): boolean => slot % 4 === 0);
}

void test('a shoe is made for the left foot and mirrored for the right', (): void => {
  const [left, right] = fitted('foot');
  assert.equal(SIDES.length, 2);
  assert.deepEqual(must(right, 'right').positions, must(left, 'left').positions.map((value: number, index: number): number => (index % 3 === 0 ? -value : value)));
  assert.deepEqual(must(right, 'right').indices, [0, 2, 1]);
});

void test('cloth is held point by point, a heel or a hanging piece by one spot', (): void => {
  assert.deepEqual(firstJoints(must(fitted('foot')[0], 'cloth')), [0, 0, 1]);
  assert.deepEqual(firstJoints(must(fitted('heel')[0], 'heel')), [0, 0, 0]);
  assert.deepEqual(firstJoints(must(fitted(new Vector3(0.05, 0.4, 0))[0], 'wing')), [1, 1, 1]);
  for (const hold of ['foot', 'heel', new Vector3(0.05, 0.4, 0)] as const) assert.deepEqual(firstJoints(must(fitted(hold)[1], 'right')), [2, 2, 2]);
  assert.ok(WORN_LEGS.heel.x > 0 && WORN_LEGS.heel.z < 0);
});

void test('the light on a new piece of skin is read off the old one under it', (): void => {
  const part: ClothPart = emptyPart('skin');
  const points = [new Vector3(0, 0, 0), new Vector3(0.02, 0, 0), new Vector3(0, 0.02, 0)].map((at: Vector3) => ({ at, shares: new Map<string, number>() }));
  part.normals.push(0, 0, 1, 1, 0, 0, 0, 0, 1);
  part.indices.push(0, 1, 2);
  const garment: Garment = { part, points, material: new Document().createMaterial('skin') };
  const lightAt: (at: Vector3) => Vector3 = normalsOn([garment]);
  assert.ok(lightAt(new Vector3(0, 0, 0.003)).distanceTo(new Vector3(0, 0, 1)) < 1e-6);
  assert.ok(lightAt(new Vector3(0.02, 0, 0.003)).distanceTo(new Vector3(1, 0, 0)) < 1e-6);
  assert.ok(lightAt(new Vector3(0.01, 0, 0.003)).distanceTo(new Vector3(1, 0, 1).normalize()) < 1e-6);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document, type Accessor } from '@gltf-transform/core';
import { tailorFit } from './traveller-fit.ts';

function sample(document: Document, name: string, left: number, height: number): Accessor {
  const points: Accessor = document.createAccessor().setType('VEC3').setArray(new Float32Array([left, height, 0, -left, height, 0, 0, 1.05, 0]));
  const normals: Accessor = document.createAccessor().setType('VEC3').setArray(new Float32Array([1, 0, 0, -1, 0, 0, 0, 0, 1]));
  const prim = document.createPrimitive().setAttribute('POSITION', points).setAttribute('NORMAL', normals);
  document.createNode(name).setMesh(document.createMesh(name).addPrimitive(prim));
  return points;
}

void test('the trousers taper inside the boots and the coat follows the shoulder without moving the waist or skin', (): void => {
  const document: Document = new Document();
  const legs: Accessor = sample(document, 'Peasant_Legs', 0.194, 0.441);
  const shoulder: Accessor = sample(document, 'Traveller_Body', 0.214, 1.54);
  const skin: Accessor = sample(document, 'Traveller_Arm_Skin', 0.214, 1.54);
  const waist: number[] = legs.getElement(2, []);
  const untouched: number[] = skin.getElement(0, []);
  tailorFit(document);
  const leg: number[] = legs.getElement(0, []);
  const other: number[] = legs.getElement(1, []);
  const front: number[] = shoulder.getElement(0, []);
  assert.ok((leg[0] ?? 1) < 0.167);
  assert.equal(leg[0], -(other[0] ?? 0));
  assert.ok((front[1] ?? 2) < 1.522);
  assert.deepEqual(legs.getElement(2, []), waist);
  assert.deepEqual(shoulder.getElement(2, []), waist);
  assert.deepEqual(skin.getElement(0, []), untouched);
});

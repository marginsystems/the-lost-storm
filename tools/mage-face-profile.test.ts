import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document, type Accessor, type Primitive } from '@gltf-transform/core';
import { must } from '../test/support.ts';
import { paintPosition, portrait, sculptPortrait, sweepFringe } from './mage-face-profile.ts';
import { pointAt, type Point } from './mage-face-shape.ts';
import { softened } from './mage-face-soft.ts';

function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

void test('the eye corners and lips stay within half a millimetre of the softer profile and the paint follows both sculpts', (): void => {
  for (const side of [-1, 1]) {
    const inner: Point = portrait([0.021 * side, 1.38, 0.05]);
    const outer: Point = portrait([0.05 * side, 1.38, 0.05]);
    const lift: number = outer[1] - inner[1];
    assert.ok(lift > 0.00035 && lift < 0.00046);
    const lip: number = Math.abs(portrait([0.009 * side, 1.325, 0.05])[0]);
    assert.ok(lip > 0.00924 && lip < 0.00933);
    for (let x: number = 0.001; x < 0.066; x += 0.004) {
      for (let y: number = 1.296; y < 1.426; y += 0.004) {
        const before: Point = [x * side, y, 0.05];
        const carved: Point = portrait(softened(before));
        assert.ok(distance(paintPosition(carved), before) < 0.00001, before.join());
      }
    }
  }
});

void test('the fringe clears the lashes and keeps its attachment at the crown and sides', (): void => {
  const tipped: Point = sweepFringe([-0.044, 1.381, 0.059]);
  assert.ok(tipped[1] > 1.384 && tipped[1] < 1.385 && tipped[2] > 0.059);
  const fixed: readonly Point[] = [[0, 1.44, 0.04], [0.075, 1.38, 0.04], [0, 1.38, -0.07], [0.05, 1.32, 0.06]];
  for (const point of fixed) assert.deepEqual(sweepFringe(point), point);
});

function patch(document: Document, name: string): Primitive {
  const vectors = (values: readonly number[]): Accessor => document.createAccessor().setType('VEC3').setArray(new Float32Array(values));
  return document.createPrimitive()
    .setMaterial(document.createMaterial().setBaseColorTexture(document.createTexture(name)))
    .setAttribute('POSITION', vectors([0.028, 1.387, 0.053, 0.04, 1.388, 0.05, 0.035, 1.377, 0.052]))
    .setAttribute('NORMAL', vectors([0, 0, 1, 0, 0, 1, 0, 0, 1]))
    .setAttribute('TEXCOORD_0', document.createAccessor().setType('VEC2').setArray(new Float32Array([0.64, 0.4, 0.84, 0.4, 0.74, 0.55])))
    .setIndices(document.createAccessor().setType('SCALAR').setArray(new Uint16Array([0, 1, 2])))
    .addTarget(document.createPrimitiveTarget('close_eyes').setAttribute('POSITION', vectors([0, -0.019, 0.001, 0, -0.02, 0.002, 0, 0, 0])));
}

function closed(part: Primitive, index: number): Point {
  const at: Point = pointAt(must(part.getAttribute('POSITION') ?? undefined, 'point'), index);
  const by: Point = pointAt(must(part.listTargets()[0]?.getAttribute('POSITION') ?? undefined, 'target'), index);
  return [at[0] + by[0], at[1] + by[1], at[2] + by[2]];
}

void test('sculpting twice leaves the same blink and keeps the fringe matched under a hood', (): void => {
  const document: Document = new Document();
  const face: Primitive = patch(document, 'head_color');
  const eyes: Primitive = patch(document, 'eyes_color');
  const crown: Primitive = patch(document, 'hair_color');
  const hood: Primitive = patch(document, 'hair_color');
  document.createMesh('body').addPrimitive(face).addPrimitive(eyes);
  document.createMesh('hair_crown').addPrimitive(crown);
  document.createMesh('hair_hood').addPrimitive(hood);
  const before: Point[] = [0, 1, 2].map((index: number): Point => closed(face, index));
  for (let pass: number = 0; pass < 2; pass += 1) {
    if (pass === 1) hood.setExtras({});
    sculptPortrait(document);
    for (const [index, base] of before.entries()) {
      for (const part of [face, eyes]) assert.ok(distance(closed(part, index), portrait(base)) < 1e-6);
      for (const part of [crown, hood]) assert.ok(distance(closed(part, index), sweepFringe(base)) < 1e-6);
    }
  }
});

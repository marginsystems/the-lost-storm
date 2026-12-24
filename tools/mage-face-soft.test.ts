import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document, type Accessor, type Primitive } from '@gltf-transform/core';
import { must } from '../test/support.ts';
import { browLine, faceOffset, facePart, pointAt, type Point } from './mage-face-shape.ts';
import { isSoft, litLip, SOFT, softBrow, softBrowOffset, softened, softenMageFace, softOffset, unsoftened } from './mage-face-soft.ts';

const MILLIMETRE: number = 0.001;
const [EYE_X, EYE_Y] = SOFT.eye.at;
const AHEAD: number = 0.05;

function length(point: Point): number {
  return Math.hypot(...point);
}

function apart(first: Point, second: Point): number {
  return Math.hypot(first[0] - second[0], first[1] - second[1], first[2] - second[2]);
}

function overFace(check: (at: Point) => void): void {
  for (let x: number = -0.066; x <= 0.066; x += 0.004) for (let y: number = 1.297; y <= 1.45; y += 0.004) for (const z of [0.01, 0.03, 0.05, 0.06]) check([x, y, z]);
}

void test('the softer face is mirrored and small, and nothing behind her cheeks or above her brows moves', (): void => {
  overFace((at: Point): void => {
    const [dx, dy, dz]: Point = softOffset(at);
    const [mx, my, mz]: Point = softOffset([-at[0], at[1], at[2]]);
    assert.ok(Math.abs(dx + mx) < 1e-12 && Math.abs(dy - my) < 1e-12 && Math.abs(dz - mz) < 1e-12);
    assert.ok(length([dx, dy, dz]) < 3 * MILLIMETRE, at.join());
  });
  for (let x: number = -0.07; x <= 0.07; x += 0.01) {
    for (let y: number = 1.24; y <= 1.46; y += 0.01) for (let z: number = -0.09; z <= 0.008; z += 0.01) assert.equal(length(softOffset([x, y, z])), 0, 'the back of her head moves');
    for (let y: number = 1.42; y <= 1.46; y += 0.01) assert.ok(length(softOffset([x, y, 0.05])) < 0.05 * MILLIMETRE, 'her forehead moves under her hair');
  }
});

void test('her eyes open taller and a little wider while the point her helmets are fitted to stays', (): void => {
  assert.ok(length(softOffset([EYE_X, EYE_Y, 0.046])) < 0.2 * MILLIMETRE);
  const [upper, lower]: readonly [Point, Point] = [softened([EYE_X, EYE_Y + 0.008, 0.05]), softened([EYE_X, EYE_Y - 0.008, 0.05])];
  assert.ok(upper[1] - lower[1] > 0.016 * 1.08 && upper[1] - lower[1] < 0.016 * 1.25);
  const [inner, outer]: readonly [Point, Point] = [softened([EYE_X - 0.015, EYE_Y, 0.05]), softened([EYE_X + 0.015, EYE_Y, 0.05])];
  assert.ok(outer[0] - inner[0] > 0.03 && outer[0] - inner[0] < 0.03 * 1.08);
});

void test('the face can be put back to what it was before, so it can be shaped again from the start', (): void => {
  overFace((at: Point): void => assert.ok(apart(unsoftened(softened(at)), at) < 1e-6, at.join()));
});

void test('her brows get thinner and softer but keep their place over the eye', (): void => {
  for (let across: number = SOFT.brow.from; across <= SOFT.brow.to; across += 0.002) {
    const thick: number = (0.001 + softBrowOffset([across, browLine(across) + 0.001, AHEAD])) - (-0.001 + softBrowOffset([across, browLine(across) - 0.001, AHEAD]));
    assert.ok(Math.abs(thick - 0.002 * SOFT.brow.thin) < 1e-9);
    assert.equal(softBrowOffset([across, 1.4, AHEAD]), softBrowOffset([-across, 1.4, AHEAD]));
    assert.ok(softBrow(across) > EYE_Y + 0.02 && Math.abs(softBrow(across) - browLine(across)) < 6 * MILLIMETRE);
  }
  assert.ok(softBrow(0.034) > softBrow(SOFT.brow.from) + 0.002, 'the brow is flat');
});

void test('the lower lip catches the light in its middle, and the cheek keeps its own', (): void => {
  const down: Point = [0, -0.6, 0.8];
  const lit: Point = litLip([0, SOFT.lip.at[1], AHEAD], down);
  assert.ok(Math.abs(length(lit) - 1) < 1e-9);
  assert.ok(lit[1] > down[1] + 0.2 && lit[2] > down[2]);
  assert.ok(apart(litLip([0.03, 1.35, AHEAD], down), down) < 1e-9);
});

interface Corner {
  readonly at: Point;
  readonly uv: readonly [number, number];
}

function patch([x, y, z]: Point, u: number, v: number, count: number): readonly Corner[] {
  return Array.from({ length: count }, (_: unknown, index: number): Corner => {
    const [across, up]: readonly [number, number] = [(index % 2) * 0.004, Math.floor(index / 2) * 0.004];
    return { at: [x + across, y + up, z], uv: [u + across, v + up] };
  });
}

const LID: Point = [0, -0.012, 0.001];

function headDocument(): Document {
  const document: Document = new Document();
  const mesh = document.createMesh('body');
  const filled = (type: 'VEC3' | 'VEC2', values: readonly (readonly number[])[]): Accessor => document.createAccessor().setType(type).setArray(new Float32Array(values.flat()));
  for (const [texture, corners] of [['head_color', patch([0.03, 1.37, 0.05], 0.4, 0.4, 24)], ['eyes_color', patch([0.035, 1.375, 0.046], 0.7, 0.5, 6)]] as const) {
    const indices: readonly number[] = Array.from({ length: corners.length - 2 }, (_: unknown, index: number): readonly number[] => (index % 2 === 0 ? [index, index + 1, index + 2] : [index + 1, index, index + 2])).flat();
    mesh.addPrimitive(document.createPrimitive()
      .setMaterial(document.createMaterial().setBaseColorTexture(document.createTexture(texture)))
      .setAttribute('POSITION', filled('VEC3', corners.map(({ at }: Corner): Point => at)))
      .setAttribute('NORMAL', filled('VEC3', corners.map((): Point => [0, 0, 1])))
      .setAttribute('TEXCOORD_0', filled('VEC2', corners.map(({ uv }: Corner): readonly number[] => uv)))
      .setIndices(document.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices)))
      .addTarget(document.createPrimitiveTarget('close_eyes').setAttribute('POSITION', filled('VEC3', corners.map((): Point => LID)))));
  }
  return document;
}

function pointsOf(accessor: Accessor | null | undefined): readonly Point[] {
  const values: Accessor = must(accessor ?? undefined, 'attribute');
  return Array.from({ length: values.getCount() }, (_: unknown, index: number): Point => pointAt(values, index));
}

void test('the model is softened once: a blink still closes on the softer face, and doing it again changes nothing', (): void => {
  const document: Document = headDocument();
  const part: Primitive = facePart(document, 'head_color');
  const before: readonly Point[] = pointsOf(part.getAttribute('POSITION'));
  assert.equal(isSoft(part), false);
  softenMageFace(document);
  assert.equal(isSoft(part), true);
  const after: readonly Point[] = pointsOf(part.getAttribute('POSITION'));
  const closing: readonly Point[] = pointsOf(part.listTargets()[0]?.getAttribute('POSITION'));
  for (const [index, at] of before.entries()) {
    const wanted: Point = softened(at);
    assert.ok(apart(must(after[index], 'corner'), wanted) < 1e-6);
    const [now, by]: readonly [Point, Point] = [must(after[index], 'corner'), must(closing[index], 'lid')];
    assert.ok(apart([now[0] + by[0], now[1] + by[1], now[2] + by[2]], softened([at[0] + LID[0], at[1] + LID[1], at[2] + LID[2]])) < 1e-6);
  }
  for (const normal of pointsOf(part.getAttribute('NORMAL'))) assert.ok(Math.abs(length(normal) - 1) < 1e-5);
  softenMageFace(document);
  assert.deepEqual(pointsOf(part.getAttribute('POSITION')), after);
});

void test('the softer face is laid over the shaped one, not instead of it', (): void => {
  assert.ok(length(faceOffset([0, 1.3625, 0.05])) > 0);
  assert.ok(length(softOffset([0, 1.3625, 0.05])) < MILLIMETRE);
});

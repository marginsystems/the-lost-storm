import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { BEARDS, beard } from './man-beard.ts';
import { combAtlas } from './man-hair-atlas.ts';
import type { Groom } from './man-hair-groom.ts';
import { flowingHair, LONG_STYLES, sweptHair } from './man-swept-hair.ts';

function checkGroom(groom: Groom): void {
  assert.ok(groom.vertices.length > 0 && groom.vertices.length < 65536);
  assert.equal(groom.corners.length % 3, 0);
  for (const i of groom.corners) assert.ok(i >= 0 && i < groom.vertices.length);
  for (const { point, normal, u, v, shade } of groom.vertices) {
    assert.ok(point.toArray().every(Number.isFinite));
    assert.ok(Math.abs(normal.length() - 1) < 0.001);
    assert.ok(u >= 0.706 && u <= 1 && v >= 0 && v <= 1);
    assert.ok(shade > 0 && shade <= 1);
  }
}

void test('combed locks stay on their own atlas and clear the eyes', (): void => {
  for (const groom of [sweptHair(false), sweptHair(true), ...LONG_STYLES.map(flowingHair)]) {
    checkGroom(groom);
    for (const { point } of groom.vertices) {
      if (point.z > 66 && Math.abs(point.x) < 50) assert.ok(point.y > 1725);
    }
  }
});

function peak(groom: Groom): number {
  let height: number = 0;
  for (const { point } of groom.vertices) height = Math.max(height, point.y);
  return height;
}

void test('the short cut keeps the forehead clear and has a lower crown than the raised quiff', (): void => {
  const short: Groom = sweptHair(false);
  for (const { point } of short.vertices) {
    if (point.z > 75 && Math.abs(point.x) < 40) assert.ok(point.y > 1748);
  }
  assert.ok(peak(short) < peak(sweptHair(true)) - 10);
});

const jaw = (a: number, p: number): Vector3 => new Vector3().setFromSphericalCoords(100, Math.PI / 2 + p * Math.PI / 180, a * Math.PI / 180).add(new Vector3(0, 1665, -10));

void test('facial hair conforms to the chin and leaves room for the lips', (): void => {
  for (const style of Object.values(BEARDS)) {
    const groom: Groom = beard(jaw, style);
    checkGroom(groom);
    for (const { point } of groom.vertices) {
      if (Math.abs(point.x) < 14) assert.ok(point.y < 1623 || point.y > 1631);
    }
  }
});

void test('strand relief is unit length and packed roughness varies across dielectric fibres', (): void => {
  const size: number = 96;
  const base = new Uint8Array(size * size * 3).fill(150);
  const normal = new Uint8Array(base.length).fill(128);
  for (let i: number = 2; i < normal.length; i += 3) normal[i] = 255;
  const packed = combAtlas(base, normal, size, true);
  const green = new Set<number>();
  for (let i: number = 0; i < normal.length; i += 3) {
    const n = new Vector3().fromArray(normal, i).divideScalar(127.5).subScalar(1);
    assert.ok(Math.abs(n.length() - 1) < 0.008 && n.z > 0);
    green.add(packed[i + 1] ?? 0);
    assert.equal(packed[i + 2], 0);
  }
  assert.ok(Math.max(...green) - Math.min(...green) > 20);
});

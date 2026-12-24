import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Vector3 } from 'three';
import { must } from '../test/support.ts';
import { anchor, maidBand, nurseCap, peakedCap, pillbox, turned, wings } from './mage-caps.ts';
import type { Soup } from './mage-cloth-shape.ts';
import { depthIn, STAND_IN, standIn } from './mage-figure-stand-in.ts';
import type { Cloth } from './mage-tailor.ts';
import type { Stitched } from './mage-uniforms.ts';

const BROW: number = 1.4;

function places(parts: readonly Stitched[]): readonly Vector3[] {
  return parts.flatMap(({ part }: Stitched): readonly Vector3[] => Array.from({ length: part.positions.length / 3 }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(part.positions, index * 3)));
}

function middle(parts: readonly Stitched[]): Vector3 {
  const at: readonly Vector3[] = places(parts);
  return at.reduce((sum: Vector3, point: Vector3): Vector3 => sum.add(point), new Vector3()).divideScalar(at.length);
}

function furthest(parts: readonly Stitched[], axis: 'x' | 'y' | 'z'): number {
  return Math.max(...places(parts).map((at: Vector3): number => at[axis]));
}

void test('every hat moves with her head and stays above her brow', (): void => {
  const hats: Readonly<Record<string, readonly Stitched[]>> = {
    maid: maidBand(standIn().hair),
    nurse: Object.values(nurseCap()).flat(),
    steward: Object.values(pillbox()).flat(),
    officer: Object.values(peakedCap()).flat(),
  };
  for (const [name, parts] of Object.entries(hats)) {
    for (const { hold } of parts) assert.equal(hold, 'head', name);
    for (const at of places(parts)) assert.ok(at.y > BROW, `the ${name} hat reaches down to ${at.y}`);
  }
});

function bandOn(soup: Soup): readonly Vector3[] {
  return places(maidBand(soup).slice(0, 1));
}

void test('the maid’s band lies on whatever hair it is given', (): void => {
  const { hair } = STAND_IN;
  const grown: Soup = { corners: standIn().hair.corners.map((value: number, index: number): number => value + (index % 3 === 1 ? 0.02 : 0)) };
  const [near, higher] = [bandOn(standIn().hair), bandOn(grown)];
  const depths: readonly number[] = near.map((at: Vector3): number => depthIn(hair, at));
  assert.ok(Math.max(...depths) > 0.01, 'the band hovers over her hair');
  assert.ok(Math.max(...depths) < 0.06 && Math.min(...depths) > -0.07);
  assert.ok(Math.abs(Math.max(...higher.map((at: Vector3): number => at.y)) - Math.max(...near.map((at: Vector3): number => at.y)) - 0.02) < 0.002);
});

void test('a crown closes where it began and rises where it is told to', (): void => {
  const crown: Cloth = turned({ place: new Matrix4(), wide: 0.1, deep: 0.08, columns: 24, profile: [[1, 0.02], [0.9, 0]], rise: (_: number, row: number): number => (row === 0 ? 0.01 : 0) });
  for (const line of crown.grid) assert.deepEqual(line[0], line[24]);
  assert.ok(Math.abs(must(crown.grid[0]?.[12], 'front').y - 0.03) < 1e-9 && Math.abs(must(crown.grid[0]?.[12], 'front').z - 0.08) < 1e-9);
  assert.ok(Math.abs(must(crown.grid[1]?.[18], 'side').x - 0.09) < 1e-9);
});

void test('the officer’s cap is wider above than at its band, with a visor that comes forward and down', (): void => {
  const { white, navy, patent } = peakedCap();
  assert.ok(furthest(white, 'x') > furthest(navy, 'x') * 1.15);
  assert.ok(furthest(patent, 'z') > furthest(navy, 'z') + 0.03);
  const tip: Vector3 = places(patent).reduce((found: Vector3, at: Vector3): Vector3 => (at.z > found.z ? at : found));
  assert.ok(tip.y < Math.min(...places(patent).filter((at: Vector3): boolean => Math.abs(at.x) < 0.002).map((at: Vector3): number => at.y)) + 0.002);
});

void test('the badges sit on the front of their hats, and the pillbox hat is tipped to one side', (): void => {
  for (const badge of [nurseCap().rose.slice(-1), peakedCap().brass.slice(1, 4)]) {
    assert.ok(Math.abs(middle(badge).x) < 0.003 && middle(badge).z > 0.04);
  }
  assert.ok(middle(pillbox().brass).z > 0.05);
  assert.ok(middle(pillbox().blue).x < -0.015);
});

void test('the wings and the anchor are even on both sides', (): void => {
  for (const shape of [wings(), ...anchor()]) {
    const across: readonly number[] = shape.getPoints(24).map((point): number => point.x);
    assert.ok(Math.abs(Math.max(...across) + Math.min(...across)) < 0.01);
  }
});

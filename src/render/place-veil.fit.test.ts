import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import type { VeilShape } from '../../sim/content/marker-types.ts';
import { withBoxUvs } from './box-uv.ts';
import { fitVeil } from './place-veil.ts';

type Corner = readonly [x: number, y: number, z: number, up: number];

const ARCH: readonly Corner[] = [[1.05, 0.42, 0, 0], [-1.05, 3.4, 0, 0], [-1.05, 0.42, 0, 0], [-1.05, 3.4, 0, 0], [1.05, 0.42, 0, 0], [1.05, 3.4, 0, 0]];
const WELL: readonly Corner[] = [
  [1, 0.02, 1.3, 1], [-1, 0.02, -1.06, 1], [-1, 0.02, 1.3, 1], [-1, 0.02, -1.06, 1], [1, 0.02, 1.3, 1], [1, 0.02, -1.06, 1],
  [1, 0.02, -1.06, 0], [-1, 0.46, -1.06, 0], [-1, 0.02, -1.06, 0], [-1, 0.46, -1.06, 0], [1, 0.02, -1.06, 0], [1, 0.46, -1.06, 0],
];

function loaded(corners: readonly Corner[]): BufferGeometry {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(corners.flatMap(([x, y, z]: Corner): number[] => [x, y, z]), 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(corners.flatMap(([, , , up]: Corner): number[] => [0, up, 1 - up]), 3));
  return withBoxUvs(geometry, new Vector3(1, 1, 1));
}

function heights(corners: readonly Corner[], shape: VeilShape): number[] {
  const geometry: BufferGeometry = loaded(corners);
  fitVeil(geometry, shape);
  const uv = geometry.getAttribute('uv');
  return corners.map((_: Corner, index: number): number => uv.getY(index));
}

void test('a curtain fills its arch from side to side, with its foot at 1 and its top at 0', (): void => {
  const geometry: BufferGeometry = loaded(ARCH);
  assert.ok(geometry.getAttribute('uv').getY(1) > 3, 'the loader gives a mesh without coordinates metres');
  fitVeil(geometry, 'arch');
  const uv = geometry.getAttribute('uv');
  ARCH.forEach(([x, y]: Corner, index: number): void => assert.deepEqual([uv.getX(index), uv.getY(index)], [x > 0 ? 1 : 0, y > 1 ? 0 : 1]));
});

void test('a curtain gets the same coordinates whatever its file holds: none, or others', (): void => {
  const bare: BufferGeometry = loaded(ARCH);
  bare.deleteAttribute('uv');
  const other: BufferGeometry = loaded(ARCH);
  other.setAttribute('uv', new Float32BufferAttribute(ARCH.flatMap(([x, y]: Corner): number[] => [x > 0 ? 1 : 0, y > 1 ? 1 : 0]), 2));
  for (const geometry of [bare, other]) {
    fitVeil(geometry, 'arch');
    ARCH.forEach(([, y]: Corner, index: number): void => assert.equal(geometry.getAttribute('uv').getY(index), y > 1 ? 0 : 1));
  }
});

void test('a well runs from its front edge to its back along the floor and then up the wall', (): void => {
  const found: readonly number[] = heights(WELL, 'well');
  WELL.forEach(([, y, z, up]: Corner, index: number): void => assert.equal(found[index], up === 1 ? (z > 0 ? 1 : 0.5) : y > 0.1 ? 0 : 0.5));
});

void test('a curtain that already fits keeps its coordinates, so a second gate never sends them again', (): void => {
  const geometry: BufferGeometry = loaded(ARCH);
  fitVeil(geometry, 'arch');
  const kept = geometry.getAttribute('uv');
  fitVeil(geometry, 'arch');
  assert.equal(geometry.getAttribute('uv'), kept);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { withBoxUvs } from './box-uv.ts';
import { fitVeil } from './place-veil.ts';

type Corner = readonly [x: number, y: number, z: number, up: number];

const ARCH: readonly Corner[] = [[1.05, 0.42, 0, 0], [-1.05, 3.4, 0, 0], [-1.05, 0.42, 0, 0], [-1.05, 3.4, 0, 0], [1.05, 0.42, 0, 0], [1.05, 3.4, 0, 0]];

function loaded(corners: readonly Corner[]): BufferGeometry {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(corners.flatMap(([x, y, z]: Corner): number[] => [x, y, z]), 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(corners.flatMap(([, , , up]: Corner): number[] => [0, up, 1 - up]), 3));
  return withBoxUvs(geometry, new Vector3(1, 1, 1));
}

void test('a curtain fills its arch from side to side, with its foot at 1 and its top at 0', (): void => {
  const geometry: BufferGeometry = loaded(ARCH);
  assert.ok(geometry.getAttribute('uv').getY(1) > 3, 'the loader gives a mesh without coordinates metres');
  fitVeil(geometry);
  const uv = geometry.getAttribute('uv');
  ARCH.forEach(([x, y]: Corner, index: number): void => assert.deepEqual([uv.getX(index), uv.getY(index)], [x > 0 ? 1 : 0, y > 1 ? 0 : 1]));
});

void test('a curtain gets the same coordinates whatever its file holds: none, or others', (): void => {
  const bare: BufferGeometry = loaded(ARCH);
  bare.deleteAttribute('uv');
  const other: BufferGeometry = loaded(ARCH);
  other.setAttribute('uv', new Float32BufferAttribute(ARCH.flatMap(([x, y]: Corner): number[] => [x > 0 ? 1 : 0, y > 1 ? 1 : 0]), 2));
  for (const geometry of [bare, other]) {
    fitVeil(geometry);
    ARCH.forEach(([, y]: Corner, index: number): void => assert.equal(geometry.getAttribute('uv').getY(index), y > 1 ? 0 : 1));
  }
});

void test('a curtain that already fits keeps its coordinates, so a second gate never sends them again', (): void => {
  const geometry: BufferGeometry = loaded(ARCH);
  fitVeil(geometry);
  const kept = geometry.getAttribute('uv');
  fitVeil(geometry);
  assert.equal(geometry.getAttribute('uv'), kept);
});

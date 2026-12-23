import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute } from 'three';
import { Color } from 'three';
import { VERGE_BLADES, vergeBlades } from './verge-blades.ts';

const HSL = { mostSaturation: 0.42 } as const;

type Attribute = BufferAttribute | InterleavedBufferAttribute;

void test('a tuft is thin blades and stalks with whole triangles and finite points', (): void => {
  const tuft: BufferGeometry = vergeBlades();
  const position: Attribute = tuft.getAttribute('position');
  const index = tuft.getIndex();
  assert.ok(index !== null);
  assert.equal(index.count % 3, 0);
  for (let i: number = 0; i < index.count; i += 1) assert.ok(index.getX(i) < position.count);
  for (let i: number = 0; i < position.count; i += 1) assert.ok(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i)));
  tuft.computeBoundingBox();
  const box = tuft.boundingBox;
  assert.ok(box !== null);
  assert.ok(box.max.y <= VERGE_BLADES.stalkHeight + VERGE_BLADES.stalkHeightRange);
  assert.ok(box.max.y > VERGE_BLADES.leastHeight);
  tuft.dispose();
});

void test('no blade is a bright saturated leaf', (): void => {
  const tuft: BufferGeometry = vergeBlades();
  const color: Attribute = tuft.getAttribute('color');
  const hsl = { h: 0, s: 0, l: 0 };
  for (let i: number = 0; i < color.count; i += 1) {
    new Color(color.getX(i), color.getY(i), color.getZ(i)).getHSL(hsl, 'srgb');
    assert.ok(hsl.s <= HSL.mostSaturation, `point ${i} has saturation ${hsl.s.toFixed(2)}`);
  }
  tuft.dispose();
});

void test('every normal leans up so a blade takes the light of the ground it stands in', (): void => {
  const tuft: BufferGeometry = vergeBlades();
  const normal: Attribute = tuft.getAttribute('normal');
  for (let i: number = 0; i < normal.count; i += 1) {
    assert.ok(normal.getY(i) > 0.9);
    assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-5);
  }
  tuft.dispose();
});

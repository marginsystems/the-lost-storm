import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry } from 'three';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { girdle, ornaments, underband } from './mage-goldwork.ts';

const PLANE: Soup = { corners: Float64Array.from(new BoxGeometry(0.33, 0.56, 0.2).translate(0, 1, 0).toNonIndexed().getAttribute('position').array) };

void test('each cut carries fitted, finite jewellery and facing normals', (): void => {
  for (const cut of ['halter', 'shorts', 'cloth', 'leather', 'plate', 'mail'] as const) {
    const parts: ClothPart[] = ornaments(PLANE, cut);
    assert.ok(parts.some((part: ClothPart): boolean => part.material === 'dawn_crystal'));
    for (const part of parts) {
      assert.ok(part.positions.every(Number.isFinite));
      assert.equal(part.normals.length, part.positions.length);
      assert.ok(part.normals.every(Number.isFinite));
      assert.equal(part.uvs.length * 3, part.positions.length * 2);
      assert.ok(part.indices.every((index: number): boolean => index >= 0 && index < part.positions.length / 3));
      if (part.material === 'dawn_inlay') assert.ok(part.positions.every((v: number, i: number): boolean => i % 3 !== 2 || (v > 0.101 && v < 0.103)));
    }
  }
});

void test('the double chain and lower band follow the body and reject missing surfaces', (): void => {
  assert.equal(girdle(PLANE, PLANE).filter((part: ClothPart): boolean => part.material === 'dawn_crystal').length, 2);
  const band = underband(PLANE);
  assert.equal(band.length, 2);
  assert.ok((band[0]?.positions[2] ?? 0) > 0.1);
  const missing: Soup = { corners: new Float64Array() };
  assert.throws((): void => void ornaments(missing, 'halter'), /Outside garment/);
  assert.throws((): void => void underband(missing), /Open midriff/);
});

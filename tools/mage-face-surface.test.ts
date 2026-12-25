import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browColor, skinColor, type Rgb } from './mage-face-paint.ts';
import { cornea, eyeRoughness, hairRoughness, portraitSurface, skinNormal } from './mage-face-surface.ts';

void test('the cheekbone catches a softer highlight than the lip, while lashes stay matte', (): void => {
  const cheek: Rgb = portraitSurface([0.042, 1.36, 0.05], 'skin');
  const lip: Rgb = portraitSurface([0.002, 1.322, 0.05], 'skin');
  const lash: Rgb = portraitSurface([0.035, 1.389, 0.05], 'lash');
  assert.ok(lip[1] + 28 < cheek[1] && cheek[1] + 22 < lash[1]);
  assert.ok(lip[0] > cheek[0]);
  for (const value of [cheek, lip, lash]) assert.equal(value[2], 0);
  assert.ok(hairRoughness(92) > hairRoughness(164));
});

void test('both eyes have a smooth curved highlight above a dark iris rim, with glTF tangent normals', (): void => {
  for (const u of [0.261, 0.739]) {
    assert.ok(eyeRoughness(u, 0.545) < eyeRoughness(u + 0.2, 0.545));
    assert.equal(cornea(u, 0.545)[2], 255);
    assert.ok(cornea(u - 0.15, 0.545)[0] < 127.5 && cornea(u + 0.15, 0.545)[0] > 127.5);
    assert.ok(cornea(u, 0.21)[1] > 127.5 && cornea(u, 0.79)[1] < 127.5);
  }
  for (const normal of [cornea(0.22, 0.61), skinNormal(19, -43)]) {
    assert.ok(Math.abs(Math.hypot(...normal.map((n: number): number => n / 127.5 - 1)) - 1) < 1e-8);
  }
});

void test('fine brow strands frame naturally shaded cheeks and the mouth crease stays matte', (): void => {
  assert.notDeepEqual(browColor([0.03, 1.405, 0.05]), browColor([0.031, 1.405, 0.05]));
  const left: Rgb = skinColor([-0.043, 1.3585, 0.05], 0);
  const right: Rgb = skinColor([0.043, 1.3585, 0.05], 0);
  assert.ok(left.every((value: number, i: number): boolean => Math.abs(value - (right[i] ?? 0)) < 10));
  const crease: Rgb = portraitSurface([0, 1.3246, 0.05], 'lipLine');
  assert.equal(crease[0], 128);
  assert.ok(crease[1] > portraitSurface([0.002, 1.322, 0.05], 'skin')[1] + 50);
});

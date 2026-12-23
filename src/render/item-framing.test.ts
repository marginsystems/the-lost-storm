import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Box3 } from 'three';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { FRAMING, hanging, oneGlove, trunk } from './item-framing.ts';

function slab(width: number, height: number, at: number): Mesh {
  const geometry: BoxGeometry = new BoxGeometry(width, height, 0.2);
  geometry.translate(at, 0, 0);
  return new Mesh(geometry, new MeshBasicMaterial());
}

void test('a chest piece with its sleeves out is framed on the trunk, and a narrow piece is framed whole', (): void => {
  const wide: Group = new Group();
  wide.add(slab(1.8, 0.7, 0));
  const framed: Vector3 = trunk(wide).getSize(new Vector3());
  assert.ok(Math.abs(framed.x - 0.7 * FRAMING.trunkWide) < 1e-6);
  assert.ok(Math.abs(framed.y - 0.7) < 1e-6);
  const narrow: Group = new Group();
  narrow.add(slab(0.5, 0.7, 0));
  assert.ok(Math.abs(trunk(narrow).getSize(new Vector3()).x - 0.5) < 1e-6);
});

void test('a pair of gloves is framed on one glove only', (): void => {
  const pair: Group = new Group();
  const both: BoxGeometry = new BoxGeometry(0.3, 0.1, 0.1);
  both.translate(-0.7, 0, 0);
  const other: BoxGeometry = new BoxGeometry(0.3, 0.1, 0.1);
  other.translate(0.7, 0, 0);
  const left: Mesh = new Mesh(both, new MeshBasicMaterial());
  const right: Mesh = new Mesh(other, new MeshBasicMaterial());
  pair.add(left, right);
  const one: Box3 = oneGlove(pair);
  assert.ok(one.min.x > 0.5);
  assert.ok(Math.abs(one.getSize(new Vector3()).x - 0.3) < 1e-6);
  const merged: Group = new Group();
  const span: BoxGeometry = new BoxGeometry(1.7, 0.1, 0.1, 16, 1, 1);
  merged.add(new Mesh(span, new MeshBasicMaterial()));
  const half: Box3 = oneGlove(merged);
  assert.ok(half.min.x >= 0.85 * FRAMING.gloveFrom - 0.11);
  assert.ok(half.max.x > 0.84);
});

void test('a charm is framed on what hangs at the bottom of its cord, not the whole loop', (): void => {
  const charm: Group = new Group();
  const loop: BoxGeometry = new BoxGeometry(0.3, 0.3, 0.01, 1, 30, 1);
  loop.translate(0, 0.15, 0);
  const pendant: BoxGeometry = new BoxGeometry(0.03, 0.03, 0.01);
  pendant.translate(0.002, -0.015, 0);
  charm.add(new Mesh(loop, new MeshBasicMaterial()), new Mesh(pendant, new MeshBasicMaterial()));
  const framed: Box3 = hanging(charm);
  const size: Vector3 = framed.getSize(new Vector3());
  assert.ok(Math.abs(framed.min.y + 0.03) < 1e-6);
  assert.ok(framed.max.y <= -0.03 + 0.33 * FRAMING.charmShare + 1e-6);
  assert.ok(size.y < 0.33 * 0.5);
});

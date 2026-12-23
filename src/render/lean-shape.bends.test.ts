import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferGeometry } from 'three';
import { BufferAttribute, CylinderGeometry, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { LEAN_SHAPE, leanShape } from './lean-shape.ts';
import { casterSimplifierReady } from './shadow-caster.ts';

const LIMB = { radius: 0.05, length: 1, around: 130, along: 12, blend: 0.09, slack: 1.3 } as const;

function bendShare(y: number): number {
  return Math.min(1, Math.max(0, (y + LIMB.blend) / (LIMB.blend * 2)));
}

function limb(skinned: boolean): BufferGeometry {
  const geometry: BufferGeometry = new CylinderGeometry(LIMB.radius, LIMB.radius, LIMB.length, LIMB.around, LIMB.along);
  if (!skinned) return geometry;
  const position = must(geometry.attributes['position'], 'position');
  const joints: Uint16Array = new Uint16Array(position.count * LEAN_SHAPE.jointsPerVertex);
  const weights: Float32Array = new Float32Array(position.count * LEAN_SHAPE.jointsPerVertex);
  for (let vertex: number = 0; vertex < position.count; vertex += 1) {
    const share: number = bendShare(position.getY(vertex));
    joints.set([0, 1], vertex * LEAN_SHAPE.jointsPerVertex);
    weights.set([1 - share, share], vertex * LEAN_SHAPE.jointsPerVertex);
  }
  geometry.setAttribute('skinIndex', new BufferAttribute(joints, LEAN_SHAPE.jointsPerVertex));
  geometry.setAttribute('skinWeight', new BufferAttribute(weights, LEAN_SHAPE.jointsPerVertex));
  return geometry;
}

function bent(point: Vector3): Vector3 {
  const turned: Vector3 = new Vector3(point.y, -point.x, point.z);
  return point.clone().lerp(turned, bendShare(point.y));
}

function furthestFromBentLimb(geometry: BufferGeometry): number {
  const position = must(geometry.attributes['position'], 'position');
  const index: BufferAttribute = must(geometry.index, 'index');
  let furthest: number = 0;
  for (let at: number = 0; at < index.count; at += LEAN_SHAPE.verticesPerTriangle) {
    const middle: Vector3 = new Vector3();
    for (let corner: number = 0; corner < LEAN_SHAPE.verticesPerTriangle; corner += 1) middle.add(bent(new Vector3().fromBufferAttribute(position, index.getX(at + corner))));
    middle.divideScalar(LEAN_SHAPE.verticesPerTriangle);
    const fromLower: number = Math.hypot(middle.x, Math.max(0, middle.y), middle.z);
    const fromUpper: number = Math.hypot(Math.max(0, -middle.x), middle.y, middle.z);
    furthest = Math.max(furthest, Math.min(fromLower, fromUpper));
  }
  return furthest;
}

function triangles(geometry: BufferGeometry): number {
  return must(geometry.index, 'index').count / LEAN_SHAPE.verticesPerTriangle;
}

void test('a thinned limb keeps its bend, so no triangle cuts across the crook of an elbow or a finger', async (): Promise<void> => {
  await casterSimplifierReady();
  const full: BufferGeometry = limb(true);
  const lean: BufferGeometry = leanShape(full);
  assert.ok(triangles(lean) < triangles(full) * 0.6, `${triangles(lean)} of ${triangles(full)}`);
  const allowed: number = furthestFromBentLimb(full) * LIMB.slack;
  assert.ok(furthestFromBentLimb(lean) <= allowed, `${furthestFromBentLimb(lean)} against ${allowed}`);
});

void test('the same limb without joints is thinned along its whole length, which is what cut the corner', async (): Promise<void> => {
  await casterSimplifierReady();
  const lean: BufferGeometry = leanShape(limb(false));
  assert.ok(furthestFromBentLimb(lean) > LIMB.radius * 2, `${furthestFromBentLimb(lean)}`);
});

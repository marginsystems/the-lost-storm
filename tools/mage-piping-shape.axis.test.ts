import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { pipingAlong, pointAt, type Cloth, type Piping } from './mage-piping-shape.ts';

const SIDES: number = 8;
const RADIUS: number = 0.05;
const ARM: Vector3 = new Vector3(1, 0, 0);

function sleeve(): Cloth {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const along of [0.2, 0.4]) {
    for (let side: number = 0; side <= SIDES; side += 1) {
      const turn: number = (side / SIDES) * Math.PI * 2;
      positions.push(along, Math.cos(turn) * RADIUS, Math.sin(turn) * RADIUS);
      normals.push(0, Math.cos(turn), Math.sin(turn));
    }
  }
  for (let side: number = 0; side < SIDES; side += 1) {
    const above: number = side + SIDES + 1;
    indices.push(side, side + 1, above + 1, side, above + 1, above);
  }
  return { positions, normals, indices };
}

function away(at: Vector3): number {
  return Math.hypot(at.y, at.z);
}

void test('piping round an arm rises along the arm and stands off it on every side', (): void => {
  const piping: Piping = pipingAlong(sleeve(), { half: 0.004, out: 0.003, axis: ARM, keep: (at: Vector3): boolean => at.x < 0.3 });
  assert.equal(piping.indices.length, SIDES * 3 * 2 * 3);
  for (let index: number = 0; index < piping.positions.length / 3; index += 1) {
    const at: Vector3 = pointAt(piping.positions, index);
    assert.ok(Math.abs(at.x - 0.2) < 0.0041, `${at.x} along the arm`);
    assert.ok(away(at) > RADIUS && away(at) < RADIUS + 0.0031, `${away(at)} from the bone`);
  }
  for (let slot: number = 0; slot < piping.indices.length; slot += 3) {
    const [a, b, c] = [0, 1, 2].map((step: number): Vector3 => pointAt(piping.positions, piping.indices[slot + step] ?? 0));
    if (a === undefined || b === undefined || c === undefined) throw new Error('Missing corner');
    const face: Vector3 = b.clone().sub(a).cross(c.clone().sub(a));
    assert.ok(face.dot(a.clone().add(b).add(c).setX(0)) > 0, `face ${slot / 3} looks inwards`);
  }
});

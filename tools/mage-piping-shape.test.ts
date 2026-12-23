import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { openEdges, pipingAlong, type Cloth, type Piping } from './mage-piping-shape.ts';

const SIDES: number = 8;

function sleeve(): Cloth {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const height of [1, 1.2]) {
    for (let side: number = 0; side <= SIDES; side += 1) {
      const turn: number = (side / SIDES) * Math.PI * 2;
      positions.push(Math.sin(turn) * 0.1, height, Math.cos(turn) * 0.1);
      normals.push(Math.sin(turn), 0, Math.cos(turn));
    }
  }
  for (let side: number = 0; side < SIDES; side += 1) {
    const above: number = side + SIDES + 1;
    indices.push(side, side + 1, above + 1, side, above + 1, above);
  }
  return { positions, normals, indices };
}

function corner(piping: Piping, index: number): Vector3 {
  return new Vector3().fromArray(piping.positions, (piping.indices[index] ?? 0) * 3);
}

void test('the open edges of a sleeve are its two ends, not the seam where it closes', (): void => {
  assert.equal(openEdges(sleeve()).length, SIDES * 2);
});

void test('piping runs along the end it is asked for, stands off the cloth and faces outwards', (): void => {
  const piping: Piping = pipingAlong(sleeve(), { half: 0.004, out: 0.003, keep: (at: Vector3): boolean => at.y < 1.1 });
  assert.equal(piping.indices.length, SIDES * 3 * 2 * 3);
  assert.equal(piping.from.length, piping.positions.length / 3);
  for (let index: number = 0; index < piping.positions.length; index += 3) {
    const at: Vector3 = new Vector3().fromArray(piping.positions, index);
    assert.ok(Math.abs(at.y - 1) < 0.0041);
    assert.ok(Math.hypot(at.x, at.z) > 0.1);
  }
  for (let index: number = 0; index < piping.indices.length; index += 3) {
    const [a, b, c] = [corner(piping, index), corner(piping, index + 1), corner(piping, index + 2)];
    const face: Vector3 = b.clone().sub(a).cross(c.clone().sub(a));
    assert.ok(face.dot(a.clone().add(b).add(c).setY(0)) > 0);
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLOSED_SHELLS, insideOut } from './closed-shells.ts';
import type { ShellPart } from './closed-shells.ts';

const CORNERS: readonly (readonly [number, number, number])[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
const OUTWARD: readonly number[] = [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3];
const INWARD: readonly number[] = [0, 1, 2, 0, 3, 1, 0, 2, 3, 1, 3, 2];

function part(faces: readonly number[], firstWeld: number, away: number): ShellPart {
  const rest: Float32Array = new Float32Array(CORNERS.length * CLOSED_SHELLS.restSize);
  for (const [index, [x, y, z]] of CORNERS.entries()) rest.set([x + away, y, z, 0], index * CLOSED_SHELLS.restSize);
  return { corners: Uint32Array.from(faces), welds: Uint32Array.from(CORNERS, (_corner: readonly [number, number, number], index: number): number => firstWeld + index), rest };
}

function normalsOf(parts: readonly ShellPart[]): Float32Array {
  const normals: number[] = [];
  for (const { corners, rest } of parts) {
    const at = (corner: number, axis: number): number => rest[(corners[corner] ?? 0) * CLOSED_SHELLS.restSize + axis] ?? 0;
    for (let corner: number = 0; corner < corners.length; corner += CLOSED_SHELLS.corners) {
      const along = (to: number, axis: number): number => at(corner + to, axis) - at(corner, axis);
      normals.push(along(1, 1) * along(2, 2) - along(1, 2) * along(2, 1), along(1, 2) * along(2, 0) - along(1, 0) * along(2, 2), along(1, 0) * along(2, 1) - along(1, 1) * along(2, 0));
    }
  }
  return Float32Array.from(normals);
}

function turned(parts: readonly ShellPart[]): readonly number[] {
  return [...insideOut(parts, normalsOf(parts), parts.length * CORNERS.length)];
}

void test('a closed shape that faces inward is found, and the one beside it is left alone', (): void => {
  assert.deepEqual(turned([part(OUTWARD, 0, 0), part(INWARD, CORNERS.length, 40)]), [0, 0, 0, 0, 1, 1, 1, 1]);
  assert.deepEqual(turned([part(OUTWARD, 0, -40)]), [0, 0, 0, 0]);
});

void test('an open shape has no inside, so it is never turned', (): void => {
  assert.deepEqual(turned([part(INWARD.slice(CLOSED_SHELLS.corners), 0, 40)]), [0, 0, 0, 0]);
});

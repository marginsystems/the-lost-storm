import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { must } from '../test/support.ts';
import type { ClothPart } from './mage-cloth-shape.ts';
import { standIn } from './mage-figure-stand-in.ts';
import { steward } from './mage-steward.ts';
import type { Figure } from './mage-uniforms.ts';

const FIGURE: Figure = standIn();
const SLACK: number = 1.05;
const SCARF: readonly (readonly Vector3[])[] = rowsOf(must(steward(FIGURE)['Mage_Uniform_Steward_Scarf']?.[0], 'scarf').part);

function rowsOf(part: ClothPart): readonly (readonly Vector3[])[] {
  const corners: readonly Vector3[] = Array.from({ length: part.positions.length / 3 }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(part.positions, index * 3));
  const first: Vector3 = must(corners[0], 'first');
  const columns: number = 1 + corners.findIndex((at: Vector3, index: number): boolean => index > 0 && at.distanceTo(first) < 1e-9);
  return Array.from({ length: corners.length / columns }, (_: unknown, row: number): readonly Vector3[] => corners.slice(row * columns, (row + 1) * columns));
}

function bendsOf(row: readonly Vector3[]): readonly number[] {
  const round: readonly number[] = row.slice(0, -1).map((at: Vector3): number => Math.hypot(at.x, at.z - FIGURE.neck.plan.middle));
  const at = (column: number): number => must(round[(column + round.length) % round.length], 'column');
  return round.map((far: number, column: number): number => Math.abs(at(column - 1) - 2 * far + at(column + 1)));
}

void test('the folds of the scarf run all the way round her neck, with no step where it closes', (): void => {
  assert.ok(SCARF.length >= 7);
  for (const [index, row] of SCARF.slice(1, -1).entries()) {
    assert.ok(must(row[0], 'first').distanceTo(must(row.at(-1), 'last')) < 1e-9, `row ${index} does not close`);
    const bends: readonly number[] = bendsOf(row);
    const seam: number = Math.max(must(bends[0], 'seam'), must(bends.at(-1), 'seam'));
    assert.ok(seam <= Math.max(...bends.slice(1, -1)) * SLACK, `row ${index} breaks by ${seam} at the seam`);
  }
});

void test('the scarf rests on her shoulders: its lower edge rises at both sides and hangs in front and behind', (): void => {
  const edge: readonly Vector3[] = must(SCARF.at(-1), 'edge');
  const heightAt = (share: number): number => must(edge[Math.round(share * (edge.length - 1))], `${share}`).y;
  for (const side of [0.25, 0.75]) for (const hanging of [0, 0.5]) assert.ok(heightAt(side) > heightAt(hanging) + 0.007, `${heightAt(side)} at ${side}, ${heightAt(hanging)} at ${hanging}`);
});

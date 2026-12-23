import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { outermost, radians, within, type Soup } from './mage-cloth-shape.ts';

const FACETS: number = 72;

function tube(radiusAt: (height: number) => number, low: number, high: number, rows: number): Soup {
  const corners: number[] = [];
  const point = (column: number, row: number): readonly number[] => {
    const height: number = low + ((high - low) * row) / rows;
    const turn: number = radians((column * 360) / FACETS);
    return [Math.sin(turn) * radiusAt(height), height, Math.cos(turn) * radiusAt(height)];
  };
  for (let row: number = 0; row < rows; row += 1) {
    for (let column: number = 0; column < FACETS; column += 1) {
      corners.push(...point(column, row), ...point(column + 1, row), ...point(column, row + 1));
      corners.push(...point(column + 1, row), ...point(column + 1, row + 1), ...point(column, row + 1));
    }
  }
  return { corners: Float64Array.from(corners) };
}

void test('a ray finds the outermost surface inside its limit', (): void => {
  const soup: Soup = { corners: Float64Array.from([...tube((): number => 0.1, 0, 1, 4).corners, ...tube((): number => 0.15, 0, 1, 4).corners, ...tube((): number => 0.5, 0, 1, 4).corners]) };
  const found: number = outermost(soup, new Vector3(0, 0.5, 0), new Vector3(0, 0, 1), 0.3);
  assert.ok(Math.abs(found - 0.15) < 1e-3, `${found}`);
  assert.equal(outermost(soup, new Vector3(0, 2, 0), new Vector3(0, 0, 1), 0.3), 0);
});

void test('a slice of a surface keeps every triangle that meets the box', (): void => {
  const soup: Soup = tube((): number => 0.1, 0, 1, 10);
  const slice: Soup = within(soup, new Vector3(-1, 0.55, -1), new Vector3(1, 0.55, 1));
  assert.equal(slice.corners.length, soup.corners.length / 10);
  const from: Vector3 = new Vector3(0, 0.55, 0);
  assert.equal(outermost(slice, from, new Vector3(1, 0, 0), 1), outermost(soup, from, new Vector3(1, 0, 0), 1));
});

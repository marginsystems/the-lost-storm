import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { must } from '../test/support.ts';
import { binding, facing, girthOf, jewel, lined, outermost, radians, within, type ClothPart, type ClothPoint, type Edge, type Girth, type SheetPlan, type Soup } from './mage-drape-shape.ts';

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

const SHEET: SheetPlan = {
  surface: (across: number, down: number): ClothPoint => {
    const degrees: number = -40 + 80 * across;
    const turn: number = radians(degrees);
    return { at: new Vector3(Math.sin(turn) * 0.2, 1 - down * 0.5, Math.cos(turn) * 0.2), degrees };
  },
  columns: 8,
  rows: 6,
};

function eachFace(part: ClothPart, check: (faceNormal: Vector3, shaded: Vector3, middle: Vector3) => void): void {
  const at = (index: number): Vector3 => new Vector3().fromArray(part.positions, index * 3);
  for (let corner: number = 0; corner < part.indices.length; corner += 3) {
    const [a, b, c] = [0, 1, 2].map((slot: number): number => must(part.indices[corner + slot], 'index'));
    if (a === undefined || b === undefined || c === undefined) continue;
    const normal: Vector3 = at(b).sub(at(a)).cross(at(c).sub(at(a)));
    if (normal.length() < 1e-9) continue;
    const shaded: Vector3 = [a, b, c].reduce((sum: Vector3, index: number): Vector3 => sum.add(new Vector3().fromArray(part.normals, index * 3)), new Vector3());
    check(normal.normalize(), shaded.normalize(), at(a).add(at(b)).add(at(c)).divideScalar(3));
  }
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

void test('hanging cloth never falls back in below the widest part of the hips', (): void => {
  const hips: Soup = tube((height: number): number => 0.12 + 0.05 * Math.exp(-(((height - 0.86) / 0.04) ** 2)), 0.7, 1, 40);
  const girth: Girth = girthOf(hips, { top: 0.96, floor: 0.74, hanging: 0.95, bridge: 0 });
  let above: number = 0;
  for (let height: number = 0.94; height > 0.7; height -= 0.01) {
    const out: number = girth(30, height);
    assert.ok(out >= above - 1e-9, `${height}`);
    above = out;
  }
  assert.ok(girth(30, 0.75) > 0.165);
});

void test('the cloth faces out, the lining faces in, and both are drawn from the side they face', (): void => {
  const [cloth, lining] = lined(SHEET, 'drape', 'drape_lining');
  assert.ok(facing(SHEET.surface, 0.5, 0.5).z > 0.99);
  eachFace(must(cloth, 'cloth'), (normal: Vector3, shaded: Vector3, middle: Vector3): void => {
    assert.ok(normal.dot(middle.clone().setY(0)) > 0);
    assert.ok(normal.dot(shaded) > 0.9);
  });
  eachFace(must(lining, 'lining'), (normal: Vector3, shaded: Vector3, middle: Vector3): void => {
    assert.ok(normal.dot(middle.clone().setY(0)) < 0);
    assert.ok(normal.dot(shaded) > 0.9);
  });
});

void test('a bound edge wraps the cloth and is drawn from outside on every edge', (): void => {
  for (const edge of ['left', 'right', 'hem', 'top'] as const satisfies readonly Edge[]) {
    let faces: number = 0;
    eachFace(binding(SHEET, edge, 0.01, 'drape_trim'), (normal: Vector3, shaded: Vector3): void => {
      faces += 1;
      assert.ok(normal.dot(shaded) > 0, edge);
    });
    assert.ok(faces > 0, edge);
  }
});

void test('a jewel stands out from the cloth it is set in', (): void => {
  const out: Vector3 = new Vector3(0, 0, 1);
  const stone: ClothPart = jewel(new Vector3(), out, new Vector3(0, 1, 0), 0.02, 0.03, 0.01, 'drape_stone');
  let faces: number = 0;
  eachFace(stone, (normal: Vector3): void => {
    faces += 1;
    assert.ok(normal.dot(out) > 0);
  });
  assert.equal(faces, 4);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { must } from '../test/support.ts';
import { addVertex, emptyPart, type ClothPart } from './mage-cloth-shape.ts';
import { standIn } from './mage-figure-stand-in.ts';
import { spotOn, steps, type Bodice, type Cloth, type Spot } from './mage-tailor.ts';
import { acrossBy, cutBodice, evened, frontRow, frontSpot, napeRow, onBody, onHead, onSkirt, spotNear, strip } from './mage-uniforms.ts';

const DOWN: Vector3 = new Vector3(0.3, -0.9, 0.3).normalize();

function lit(at: Vector3, normal: Vector3): Vector3 {
  const part: ClothPart = emptyPart('cloth');
  addVertex(part, at, normal, 0, 0);
  return new Vector3().fromArray(evened(part).normals);
}

function top(): Bodice {
  return cutBodice(standIn(), { open: (height: number): number => (height <= 1.1 ? 0 : 0.5 * (height - 1.1)), neckline: [new Vector3(0.045, 1.215, 0.04), new Vector3(0.052, 1.252, 0.004), new Vector3(0.038, 1.26, -0.054), new Vector3(0, 1.25, -0.061)] });
}

void test('no part of her front falls into black shade, and sleeves and shoulders keep their own light', (): void => {
  const under: Vector3 = lit(new Vector3(0.08, 1.11, 0.1), DOWN);
  assert.ok(under.y > -0.35 && under.z > 0.5, under.toArray().join(', '));
  assert.ok(Math.abs(under.length() - 1) < 1e-9);
  for (const at of [new Vector3(0.18, 1.16, 0.02), new Vector3(0.05, 1.25, 0)]) assert.ok(lit(at, DOWN).distanceTo(DOWN) < 1e-6);
});

void test('a lining still faces the body after its light is evened', (): void => {
  const inside: Vector3 = lit(new Vector3(0.08, 1.11, 0.1), DOWN.clone().negate());
  assert.ok(inside.z < -0.5 && inside.x < 0);
});

void test('each part is held by what it is sewn to', (): void => {
  const part: ClothPart = emptyPart('cloth');
  assert.deepEqual([onBody(part), onSkirt(part), onHead(part)].map(({ hold }) => hold), ['body', 'skirt', 'head']);
});

void test('places on a top are found by height, by distance and by a point near them', (): void => {
  const bodice: Bodice = top();
  assert.equal(frontRow(bodice, bodice.plan.waist), 0);
  assert.equal(frontRow(bodice, bodice.plan.pit), bodice.plan.down);
  const nape: number = napeRow(bodice);
  assert.equal(must(bodice.grid[nape]?.[0], 'nape').x, 0);
  assert.ok(must(bodice.grid[nape - 1]?.[0], 'neck').x > 0);
  const column: number = acrossBy(bodice, 8, 0.03);
  const walked: number = steps(20).slice(1).reduce((far: number, share: number): number => far + spotOn(bodice, { row: 8, column: column * share }).at.distanceTo(spotOn(bodice, { row: 8, column: column * (share - 0.05) }).at), 0);
  assert.ok(Math.abs(walked - 0.03) < 0.0005, `${walked}`);
  const wanted: Vector3 = must(bodice.grid[6]?.[4], 'place');
  assert.ok(spotNear(bodice, wanted.clone().add(new Vector3(0.0005, 0, 0.001))).at.distanceTo(wanted) < 1e-9);
});

void test('a button on the front line sits in the very middle and stands straight on the slope there', (): void => {
  const bodice: Bodice = top();
  for (const height of [1.02, 1.06, 1.09]) {
    const row: number = frontRow(bodice, height);
    const { at, normal }: Spot = frontSpot(bodice, row);
    assert.deepEqual([at.x, normal.x], [0, 0]);
    assert.ok(Math.abs(normal.length() - 1) < 1e-9 && normal.z > 0.5, normal.toArray().join(', '));
    const rise: Vector3 = frontSpot(bodice, row + 0.2).at.sub(frontSpot(bodice, row - 0.2).at).normalize();
    assert.ok(Math.abs(rise.dot(normal)) < 0.1, `${rise.dot(normal)} at ${height}`);
  }
});

void test('a strip covers the rows it is asked to cover and stands off them', (): void => {
  const bodice: Bodice = top();
  const band: Cloth = strip(bodice, [2, 4], [0, 12], 12, 0.002);
  const heights: readonly number[] = band.grid.flat().map((at: Vector3): number => at.y);
  assert.ok(Math.abs(Math.min(...heights) - must(bodice.grid[2]?.[6], 'low').y) < 0.002);
  assert.ok(Math.abs(Math.max(...heights) - must(bodice.grid[4]?.[6], 'high').y) < 0.002);
  const spot = spotOn(bodice, { row: 3, column: 6 });
  assert.ok(Math.abs(must(band.grid[2]?.[7], 'middle').clone().sub(spot.at).dot(spot.normal) - 0.002) < 1e-4);
});

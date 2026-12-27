import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { outermost, type Soup } from './mage-cloth-shape.ts';
import { bootWeights, travellerBoots, type BootCut } from './traveller-boots.ts';

const cuts: readonly BootCut[] = travellerBoots();

function shell(key: string): Soup {
  const triangles: number[] = [];
  for (const { cloth } of cuts) {
    if (cloth.material !== key) continue;
    for (const at of cloth.indices) triangles.push(...cloth.positions.slice(3 * at, 3 * at + 3));
  }
  return { corners: new Float64Array(triangles) };
}

void test('both heels flow into low boots and the trouser cloth tucks inside the collar', (): void => {
  const leather = shell('strap');
  const hose = shell('lining');
  for (const side of [-1, 1]) {
    const at = (body: Soup, y: number, outward: number, forward: number): number =>
      outermost(body, new Vector3(0.091 * side, y, -0.06), new Vector3(outward * side, 0, forward), 0.26);
    let last: number = at(leather, 0.02, 0, -1);
    for (let mm: number = 24; mm <= 176; mm += 4) {
      const depth: number = at(leather, mm / 1000, 0, -1);
      assert.ok(depth > 0.04 && depth < 0.079);
      assert.ok(Math.abs(last - depth) < 0.005);
      last = depth;
    }
    assert.equal(at(leather, 0.24, 1, 0), 0);
    assert.ok(at(hose, 0.186, 1, 0) < at(leather, 0.186, 1, 0));
    assert.ok(at(hose, 0.378, 1, 0) > at(hose, 0.24, 1, 0) * 1.45);
    assert.ok(at(hose, 0.378, 0, -1) > at(hose, 0.378, 0, 1) + 0.015);
    assert.ok(at(leather, 0.034, 0, 1) > 0.2);
  }
});

void test('toe flex and ankle bend use only joints from the same leg on every material', (): void => {
  for (const { cloth, colours } of cuts) {
    assert.equal(colours.length, cloth.positions.length);
    assert.ok(cloth.normals.every(Number.isFinite) && cloth.uvs.every(Number.isFinite));
    for (let i: number = 0; i < cloth.positions.length; i += 3) {
      const point: Vector3 = new Vector3().fromArray(cloth.positions, i);
      const weights = bootWeights(point);
      assert.ok(Math.abs([...weights.values()].reduce((sum: number, weight: number): number => sum + weight, 0) - 1) < 1e-6);
      const side: string = point.x > 0 ? '_l' : '_r';
      for (const [name, share] of weights) assert.ok(name.endsWith(side) && share >= -1e-6 && share <= 1);
      if (point.z > 0.12) assert.equal(weights.get('ball' + side), 1);
      if (point.y > 0.16 && point.y < 0.45) assert.equal(weights.get('calf' + side), 1);
      if (point.z < -0.08 && point.y < 0.06) assert.equal(weights.get('foot' + side), 1);
    }
  }
});

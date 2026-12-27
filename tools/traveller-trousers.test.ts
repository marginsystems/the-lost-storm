import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { outermost, type Soup } from './mage-cloth-shape.ts';
import { required } from './mage-worn-parts.ts';
import { trousers, trouserWeights } from './traveller-trousers.ts';

const { cloth, colours } = trousers();

function seamKey(v: Vector3): string {
  return v.toArray().map((x: number): number => Math.round(x * 1e6)).join(',');
}

void test('the twill has open edges only inside the boots and at the waist', (): void => {
  assert.equal(cloth.material, 'lining');
  assert.equal(colours.length, cloth.positions.length);
  assert.ok([...colours, ...cloth.normals, ...cloth.uvs].every(Number.isFinite));
  const edges = new Map<string, { count: number; readonly low: number; readonly high: number }>();
  const point = (at: number): Vector3 => new Vector3().fromArray(cloth.positions, 3 * required(cloth.indices[at], 'index'));
  for (let start: number = 0; start < cloth.indices.length; start += 3) {
    for (let k: number = 0; k < 3; k++) {
      const a = point(start + k);
      const b = point(start + (k + 1) % 3);
      const id: string = [seamKey(a), seamKey(b)].toSorted().join('/');
      const edge = edges.get(id) ?? { count: 0, low: Math.min(a.y, b.y), high: Math.max(a.y, b.y) };
      edge.count++;
      edges.set(id, edge);
    }
  }
  assert.ok(edges.size > 0);
  for (const [id, { count, low, high }] of edges) {
    if (low > 1.04 || high < 0.18) continue;
    assert.equal(count, 2, id);
  }
});

void test('both legs keep a full calf and bend gradually across the knee without a cuff', (): void => {
  const shell: Soup = { corners: Float64Array.from(cloth.indices.flatMap((id: number): number[] => cloth.positions.slice(3 * id, 3 * id + 3))) };
  const weights = trouserWeights((): never => { throw new Error('Knee reached the waistband'); });
  for (const side of [-1, 1]) {
    const at = (height: number): Vector3 => new Vector3(side * 0.091, height, -0.04);
    const span = (height: number): number => outermost(shell, at(height), new Vector3(side, 0, 0), 0.2);
    assert.ok(span(0.378) > span(0.24) * 1.45);
    let previous: number = span(0.44);
    let weight: number = 0;
    for (let mm: number = 444; mm < 640; mm += 4) {
      const width: number = span(mm / 1000);
      assert.ok(width > 0.05 && Math.abs(previous - width) < 0.004);
      previous = width;
      const next: number = required(weights(at(mm / 1000)).get(side > 0 ? 'thigh_l' : 'thigh_r'), 'thigh');
      assert.ok(next >= weight && next - weight < 0.05);
      weight = next;
    }
    assert.equal(weight, 1);
  }
});

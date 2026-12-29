import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { test } from 'node:test';
import { ROAD_CONTENT, roadZone } from '../../test/road-support.ts';
import { must, zoneOf } from '../../test/support.ts';
import { groundBatches } from './ground.ts';

void test('a spill touching opposite corners keeps the original vertices and only the two visible triangles', (): void => {
  const zone = roadZone({ terrain: null, cellSize: 24, tiles: ['c  ', ' s ', '  c'], floors: { c: 'cobble', s: 'silt' } });
  const { fringe } = groundBatches(ROAD_CONTENT, zone);
  const edge = must(fringe.get('silt'), 'silt');
  assert.equal(edge.cells, null);
  assert.equal(edge.wideIndices, false);
  assert.deepEqual([...edge.uvs], [21, 21, 24, 21, 21, 24, 24, 24, 48, 48, 51, 48, 48, 51, 51, 51]);
  assert.deepEqual(edge.colors.filter((_: number, lane: number): boolean => lane % 4 === 3), new Float32Array([0, 0, 0, 1, 1, 0, 0, 0]));
  assert.deepEqual([...edge.indices], [1, 2, 3, 4, 6, 5]);
});

void test('the Hall retains every painted corner and draws no empty triangles on either overlay layer', (t: TestContext): void => {
  const { fringe, overlay } = groundBatches(ROAD_CONTENT, zoneOf(ROAD_CONTENT, 'hall_of_time'));
  for (const [surface, layer] of [...fringe, ...overlay]) {
    const painted: Set<number> = new Set();
    for (let at: number = 3; at < layer.colors.length; at += 4) {
      if (layer.colors[at] !== 0) painted.add((at - 3) / 4);
    }
    const touched: Set<number> = new Set();
    for (let at: number = 0; at < layer.indices.length; at += 3) {
      const triangle = layer.indices.subarray(at, at + 3);
      assert.ok(triangle.some((vertex: number): boolean => painted.has(vertex)), surface);
      for (const vertex of triangle) if (painted.has(vertex)) touched.add(vertex);
    }
    assert.deepEqual(touched, painted, surface);
    if (layer.cells !== null) assert.equal(layer.cells.starts.at(-1), layer.indices.length, surface);
    t.diagnostic(`${surface} draws ${layer.indices.length / 3} triangles across the Hall`);
  }
});

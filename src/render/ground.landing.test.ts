import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import type { GroundBatches } from './ground.ts';
import { groundBatches } from './ground.ts';

void test('the Landing blends its paths, moss and plaza and reuses interior vertices', (): void => {
  const content = loadContent();
  const zone: ZoneDef | undefined = content.zones.get('the_landing');
  if (zone === undefined) throw new Error('missing the_landing');
  const ground: GroundBatches = groundBatches(content, zone);
  for (const surface of ['worn_path', 'lichen_stone', 'pale_flagstone']) {
    const edge = ground.fringe.get(surface);
    assert.ok(edge !== undefined);
    assert.ok(edge.colors.some((value: number, i: number): boolean => i % 4 === 3 && value > 0 && value < 1));
  }
  for (const batch of ground.solid.values()) {
    const vertices: number = batch.positions.length / 3;
    assert.ok(vertices < batch.indices.length / 3);
    assert.ok(batch.indices.every((index: number): boolean => index < vertices));
  }
});

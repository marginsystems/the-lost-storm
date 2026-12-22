import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SurfaceDef } from '../../sim/content/types.ts';

const content: Content = loadContent();

function litOf(id: string): string | undefined {
  const surface: SurfaceDef | undefined = content.surfaces.get(id);
  return surface?.glow?.lit;
}

void test('every molten ground is a pool, and the crust that is safe to walk only has veins', (): void => {
  for (const id of ['lava', 'molten', 'vent_ground']) {
    assert.equal(litOf(id), 'pool', id);
    assert.ok(content.surfaces.get(id)?.heat !== null, `${id} burns`);
  }
  assert.equal(litOf('cooled_crust'), 'vein');
  assert.equal(content.surfaces.get('cooled_crust')?.heat, null);
});

void test('water and swamp keep the glow of their tint', (): void => {
  assert.equal(litOf('sluice_water'), 'tint');
  assert.equal(litOf('poison_swamp'), 'tint');
});

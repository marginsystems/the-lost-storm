import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { exploreGrid } from '../../sim/world/exploration.ts';
import type { ExploreGrid } from '../../sim/world/exploration.ts';
import type { World } from '../../sim/world/types.ts';
import { worldIn } from '../../test/support.ts';
import { createLayerPixels, LAYER } from './layer.ts';
import type { LayerPixels } from './layer.ts';

const REACH: number = 9;

function walkedIn(zone: string): { readonly world: World; readonly explore: ExploreGrid; readonly seen: Uint8Array } {
  const world: World = worldIn(loadContent(), zone, 3);
  const explore: ExploreGrid = exploreGrid(world.zone);
  const seen: Uint8Array = new Uint8Array(explore.columns * explore.rows);
  for (let row: number = 0; row < explore.rows; row += 1) {
    for (let column: number = 0; column < explore.columns; column += 1) {
      if (Math.hypot(column + 0.5 - world.player.pos.x, row + 0.5 - world.player.pos.z) < REACH) seen[row * explore.columns + column] = 1;
    }
  }
  world.player.explored[zone] = seen;
  world.player.exploredRevision += 1;
  return { world, explore, seen };
}

void test('the edge of explored ground fades over several cells instead of stopping in steps', (): void => {
  const { world } = walkedIn('hall_of_time');
  const pixels: LayerPixels = createLayerPixels();
  pixels.update(world);
  const shades: Set<number> = new Set<number>();
  for (let at: number = 0; at < pixels.data.length; at += LAYER.channels) if (pixels.data[at] === LAYER.floor[0]) shades.add(pixels.data[at + 3] ?? 0);
  assert.ok(shades.has(LAYER.floor[3]));
  assert.ok(shades.size > 12, `${shades.size} shades`);
});

void test('the soft edge never shows ground the hero has not seen', (): void => {
  const { world, explore, seen } = walkedIn('hall_of_time');
  const pixels: LayerPixels = createLayerPixels();
  pixels.update(world);
  const size: number = world.grid.cellSize / explore.cellSize;
  for (let row: number = 0; row < pixels.rows; row += 1) {
    for (let column: number = 0; column < pixels.columns; column += 1) {
      if (seen[Math.floor((row + 0.5) * size) * explore.columns + Math.floor((column + 0.5) * size)] === 1) continue;
      assert.equal(pixels.data[(row * pixels.columns + column) * LAYER.channels + 3], 0);
    }
  }
});

void test('outlines use the painted discovery snapshot until the next refresh and never wrap across rows', (): void => {
  const { world, seen } = walkedIn('hall_of_time');
  const pixels: LayerPixels = createLayerPixels();
  seen.fill(1);
  pixels.update(world);
  seen.fill(0);
  world.player.exploredRevision += 1;
  assert.equal(pixels.light(0, 1), 1);
  assert.equal(pixels.light(pixels.columns - 1, 0), 1);
  assert.equal(pixels.light(pixels.columns, 0), 0);
  assert.equal(pixels.light(-1, 1), 0);
  pixels.update(world);
  assert.equal(pixels.light(0, 1), 0);
  assert.equal(pixels.light(pixels.columns - 1, 0), 0);
});

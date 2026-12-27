import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { exploreGrid, exploredCells, revealAround } from '../../sim/world/exploration.ts';
import { stepWorld } from '../../sim/world/step.ts';
import { must, worldIn } from '../../test/support.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { buildDescent, floorOf } from '../../sim/world/descent-path.ts';
import { zoneGrid } from '../../sim/nav/marker-bodies.ts';
import { createLayerPixels, LAYER } from './layer.ts';
import type { LayerPixels, LayerRect } from './layer.ts';
import { outlineOf, patchesIn } from './outline.ts';

const content = loadContent();

function freshWorld(): World {
  return createWorld(loadContent(), { seed: 1, save: null, opening: true });
}

void test('a fully explored layer paints the whole grid once and skips unchanged revisions', () => {
  const world: World = freshWorld();
  const pixels: LayerPixels = createLayerPixels();
  exploredCells(world, world.zone).fill(1);
  const first: LayerRect | null = pixels.update(world);
  assert.deepEqual(first, { column: 0, row: 0, columns: world.grid.columns, rows: world.grid.rows });
  assert.equal(pixels.update(world), null);
  world.player.exploredRevision += 1;
  assert.equal(pixels.update(world), null);
});

void test('a step into new ground repaints only the cells around it, and matches a full repaint', () => {
  const world: World = freshWorld();
  const pixels: LayerPixels = createLayerPixels();
  pixels.update(world);
  const start = { x: world.player.pos.x, z: world.player.pos.z };
  const rects: LayerRect[] = [];
  for (let step: number = 0; step < 12; step += 1) {
    if (!revealAround(world, { x: start.x + step * 1.5, z: start.z + step * 0.5 })) continue;
    const rect: LayerRect | null = pixels.update(world);
    assert.notEqual(rect, null);
    if (rect !== null) rects.push(rect);
  }
  assert.ok(rects.length > 2);
  for (const rect of rects) assert.ok(rect.columns * rect.rows < (world.grid.columns * world.grid.rows) / 10);
  const whole: LayerPixels = createLayerPixels();
  whole.update(world);
  assert.deepEqual(pixels.data, whole.data);
  assert.ok(pixels.data.some((value: number): boolean => value > 0));
});

void test('a new grid repaints in full', () => {
  const world: World = freshWorld();
  const pixels: LayerPixels = createLayerPixels();
  exploredCells(world, world.zone).fill(1);
  pixels.update(world);
  world.grid = { ...world.grid };
  assert.deepEqual(pixels.update(world), { column: 0, row: 0, columns: world.grid.columns, rows: world.grid.rows });
});

void test('a fresh Descent traces only revealed patches and clears the previous layer even for a blank new route', (): void => {
  const host = must(content.zones.get('lava_depths_3'), 'Lava Depths');
  const world: World = worldIn(content, host.id, 29);
  const floor = buildDescent(content, host, { zone: host.id, pins: [], depth: 5, route: { layout: 2, seed: 23, choices: [] } });
  world.zone = floor;
  world.grid = zoneGrid(content, floor);
  const cells: Uint8Array = exploredCells(world, floor);
  const full: LayerPixels = createLayerPixels();
  cells.fill(1);
  full.update(world);
  cells.fill(0);
  assert.ok(revealAround(world, floor.playerStart));
  full.update(world);
  const fresh: LayerPixels = createLayerPixels();
  const rect: LayerRect = must(fresh.update(world), 'arrival');
  assert.ok(rect.columns * rect.rows < fresh.columns * fresh.rows / 10);
  assert.deepEqual(fresh.data, full.data);
  const all = patchesIn({ column: 0, row: 0, columns: full.columns, rows: full.rows }, full.columns, full.rows);
  const visible = patchesIn(rect, fresh.columns, fresh.rows);
  assert.ok(visible.length < all.length / 4);
  let strokes: number = 0;
  for (const patch of all) {
    const lines = outlineOf(full, patch);
    const traced: boolean = visible.some((p): boolean => p.column === patch.column && p.row === patch.row);
    assert.deepEqual(traced ? outlineOf(fresh, patch) : { clear: [], faint: [] }, lines);
    strokes += lines.clear.length + lines.faint.length;
  }
  assert.ok(strokes > 0);
  const old = fresh.data;
  world.grid = { ...world.grid };
  cells.fill(0);
  assert.deepEqual(fresh.update(world), { column: 0, row: 0, columns: 0, rows: 0 });
  assert.notEqual(fresh.data, old);
  assert.ok(fresh.data.every((value: number): boolean => value === 0));
  assert.equal(fresh.update(world), null);
});

const voidId: string = must([...content.zones.values()].find((zone: ZoneDef): boolean => zone.kind === 'void'), 'void zone').id;

function wallCells(pixels: LayerPixels): number[] {
  const cells: number[] = [];
  for (let at: number = 0; at < pixels.data.length; at += LAYER.channels) {
    if (pixels.data[at + 3] === 0) continue;
    if (pixels.data[at] === LAYER.wall[0] && pixels.data[at + 1] === LAYER.wall[1] && pixels.data[at + 2] === LAYER.wall[2]) cells.push(at / LAYER.channels);
  }
  return cells;
}

void test('the map of a zone shows a wall only where the grid has one, in every zone', () => {
  for (const zone of content.zones.values()) {
    const world: World = worldIn(content, zone.id, 3);
    stepWorld(world, [], 1 / 30);
    const pixels: LayerPixels = createLayerPixels();
    pixels.update(world);
    for (const cell of wallCells(pixels)) assert.equal(world.grid.solid[cell], 1, `${zone.id} cell ${cell}`);
  }
});

void test('walking a void through recentres and a rising shore never leaves a rock on the map that the world has lost', () => {
  const world: World = worldIn(content, voidId, 3);
  world.wake = null;
  world.player.flags['opening'] = 'read';
  const pixels: LayerPixels = createLayerPixels();
  let rocksSeen: number = 0;
  let recentres: number = 0;
  let lastShift = { ...world.shift };
  for (let step: number = 0; step < 60 * 70; step += 1) {
    stepWorld(world, [{ type: 'move', held: true, dest: { x: world.player.pos.x + world.heading.x * 20, z: world.player.pos.z + world.heading.z * 20 } }], 1 / 60);
    if (world.shift.x !== lastShift.x || world.shift.z !== lastShift.z) recentres += 1;
    lastShift = { ...world.shift };
    if (step % 90 !== 0) continue;
    pixels.update(world);
    const cells: number[] = wallCells(pixels);
    rocksSeen = Math.max(rocksSeen, cells.length);
    for (const cell of cells) assert.equal(world.grid.solid[cell], 1, `step ${step} cell ${cell}`);
    const whole: LayerPixels = createLayerPixels();
    whole.update(world);
    assert.deepEqual(pixels.data, whole.data, `step ${step}`);
  }
  assert.ok(recentres >= 2, `recentred ${recentres} times`);
  assert.ok(rocksSeen > 0);
});

void test('each Descent paints only its discovered route, even with a fully explored campaign host', (): void => {
  const host = must(content.zones.get('dam_of_hours'), 'host');
  const world = worldIn(content, host.id, 1);
  const campaign = exploreGrid(host);
  const known = new Uint8Array(campaign.columns * campaign.rows).fill(1);
  world.player.explored[host.id] = known;
  const layers = [createLayerPixels(), createLayerPixels({ ...LAYER, wallCells: 1 })];
  for (const layer of layers) layer.update(world);
  for (const seed of [7, 42]) {
    const zone = buildDescent(content, host, { zone: host.id, pins: [], depth: 1, route: { layout: 2, seed, choices: [] } });
    const floor = must(floorOf(zone), 'floor');
    world.zone = zone;
    world.grid = zoneGrid(content, zone);
    for (const layer of layers) {
      assert.ok(layer.update(world));
      assert.ok(layer.data.every((value): boolean => value === 0));
      assert.equal(layer.light(Math.floor(zone.playerStart.x / layer.cellSize), Math.floor(zone.playerStart.z / layer.cellSize)), 0);
    }
    const alpha = (layer: LayerPixels, x: number, z: number): number => {
      const index = Math.floor(z / world.grid.cellSize) * layer.columns + Math.floor(x / world.grid.cellSize);
      return must(layer.data[index * LAYER.channels + 3], 'alpha');
    };
    const fork = must(floor.forks[0], 'fork');
    for (const point of [zone.playerStart, { x: fork.left, z: fork.cut }]) {
      assert.ok(revealAround(world, point));
      const whole: LayerPixels = createLayerPixels();
      whole.update(world);
      for (const layer of layers) {
        const rect: LayerRect = must(layer.update(world), 'discovery');
        for (const patch of patchesIn(rect, layer.columns, layer.rows)) assert.deepEqual(outlineOf(layer, patch), outlineOf(whole, patch));
        assert.equal(layer.light(Math.floor(point.x / layer.cellSize), Math.floor(point.z / layer.cellSize)), 1);
        assert.ok(alpha(layer, point.x, point.z) > 0);
        assert.ok(alpha(layer, zone.playerStart.x, zone.playerStart.z) > 0);
        assert.equal(alpha(layer, floor.middle, floor.arena), 0);
        assert.equal(layer.update(world), null);
      }
    }
    assert.equal(world.player.explored[host.id], known);
  }
});

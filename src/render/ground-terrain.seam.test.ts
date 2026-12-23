import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { FloorStack } from './floor-stack.ts';
import { createFloorStack, FLOOR_STACK } from './floor-stack.ts';
import type { Batch } from './ground.ts';
import { buildTerrainGround, GROUND_TERRAIN } from './ground-terrain.ts';
import { compareFringes } from './layered-floor.ts';

const content: Content = loadContent();

function caveOf(tiles: readonly string[]): ZoneDef {
  const zone: ZoneDef | undefined = content.zones.get('under_hall');
  if (zone === undefined || zone.terrain === null) throw new Error('missing under_hall');
  return { ...zone, tiles, terrain: { ...zone.terrain, blends: [], levels: tiles.map((row: string): string => '0'.repeat(row.length)) } };
}

function spillOf(surface: string): number {
  return content.surfaces.get(surface)?.spill ?? 0;
}

function floorOf(zone: ZoneDef): FloorStack {
  const rest: Batch = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
  const kept: FloorStack[] = [];
  buildTerrainGround(
    zone,
    {
      batchFor: (): Batch => rest,
      floor: (solids: readonly string[], fringes: readonly string[], blends: readonly string[]): FloorStack | null => {
        const made: FloorStack | null = createFloorStack(solids, fringes, blends);
        if (made !== null) kept.push(made);
        return made;
      },
    },
    spillOf,
  );
  const [stack] = kept;
  if (stack === undefined) throw new Error('no floor');
  return stack;
}

function mixAt(stack: FloorStack, vertex: number): number[] {
  const mix: number[] = stack.surfaces.map((_: string, layer: number): number => (layer === stack.solid[vertex] ? 1 : 0));
  const order: string[] = stack.fringes.toSorted((a: string, b: string): number => compareFringes(content, a, b));
  for (const id of order) {
    const slot: number = stack.fringes.indexOf(id);
    const lanes: readonly number[] = slot < FLOOR_STACK.lanes ? stack.fringeLow : stack.fringeHigh;
    const cover: number = lanes[vertex * FLOOR_STACK.lanes + (slot % FLOOR_STACK.lanes)] ?? 0;
    const layer: number = stack.surfaces.indexOf(id);
    for (let at: number = 0; at < mix.length; at += 1) mix[at] = (mix[at] ?? 0) * (1 - cover) + (at === layer ? cover : 0);
  }
  return mix;
}

function widestSeam(stack: FloorStack): number {
  const known: Map<string, number[]> = new Map<string, number[]>();
  let widest: number = 0;
  for (let vertex: number = 0; vertex < stack.positions.length / 3; vertex += 1) {
    const place: string = `${String(stack.uvs[vertex * 2])},${String(stack.uvs[vertex * 2 + 1])}`;
    const mix: number[] = mixAt(stack, vertex);
    const other: number[] | undefined = known.get(place);
    if (other === undefined) known.set(place, mix);
    else mix.forEach((share: number, layer: number): void => void (widest = Math.max(widest, Math.abs(share - (other[layer] ?? 0)))));
  }
  return widest;
}

void test('a track that crosses the floor of a cave fades on every side of it, with no seam between two tiles', (): void => {
  const stack: FloorStack = floorOf(caveOf(['ccccccccc', 'cccccctcc', 'ggcccttcc', 'gggcttccc', 'gggttcmmm', 'cgttccmmm', 'cttccccmm', 'ccccccccc']));
  assert.ok(stack.surfaces.includes('cave_track') && stack.surfaces.includes('cave_gravel') && stack.surfaces.includes('mud'));
  assert.ok(widestSeam(stack) <= GROUND_TERRAIN.fringeLeast, `the floor jumps by ${widestSeam(stack).toFixed(2)} between two tiles`);
});

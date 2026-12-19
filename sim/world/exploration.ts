import type { ZoneDef } from '../content/types.ts';
import type { ReadonlyVec2 } from '../math.ts';
import { floorOf } from './descent-path.ts';
import { partyMembers } from './party.ts';
import type { PlayerState, World } from './types.ts';

export const EXPLORE = {
  cellSize: 1,
  revealRadius: 14,
  runSeparator: '.',
} as const;

export interface ExploreGrid {
  readonly columns: number;
  readonly rows: number;
  readonly cellSize: number;
}

export function exploreGrid(zone: ZoneDef): ExploreGrid {
  return {
    columns: Math.ceil(((zone.tiles[0]?.length ?? 0) * zone.cellSize) / EXPLORE.cellSize),
    rows: Math.ceil((zone.tiles.length * zone.cellSize) / EXPLORE.cellSize),
    cellSize: EXPLORE.cellSize,
  };
}

export function exploredCells(world: World, zone: ZoneDef, hero: PlayerState = world.player): Uint8Array {
  const floor = floorOf(zone);
  const known: Uint8Array | undefined = floor === undefined ? hero.explored[zone.id] : floor.fog.get(hero);
  if (known !== undefined) return known;
  const grid: ExploreGrid = exploreGrid(zone);
  const fresh: Uint8Array = new Uint8Array(grid.columns * grid.rows);
  if (floor === undefined) hero.explored[zone.id] = fresh;
  else floor.fog.set(hero, fresh);
  return fresh;
}

export function isExplored(world: World, x: number, z: number): boolean {
  const grid: ExploreGrid = exploreGrid(world.zone);
  const column: number = Math.floor(x / grid.cellSize);
  const row: number = Math.floor(z / grid.cellSize);
  if (column < 0 || row < 0 || column >= grid.columns || row >= grid.rows) return false;
  const floor = floorOf(world.zone);
  const cells = floor === undefined ? world.player.explored[world.zone.id] : floor.fog.get(world.player);
  return cells?.[row * grid.columns + column] === 1;
}

export function revealAround(world: World, centre: ReadonlyVec2, hero: PlayerState = world.player): boolean {
  const grid: ExploreGrid = exploreGrid(world.zone);
  const cells: Uint8Array = exploredCells(world, world.zone, hero);
  const reach: number = Math.ceil(EXPLORE.revealRadius / grid.cellSize);
  const centreColumn: number = Math.floor(centre.x / grid.cellSize);
  const centreRow: number = Math.floor(centre.z / grid.cellSize);
  let changed: boolean = false;
  for (let row: number = Math.max(0, centreRow - reach); row <= Math.min(grid.rows - 1, centreRow + reach); row += 1) {
    for (let column: number = Math.max(0, centreColumn - reach); column <= Math.min(grid.columns - 1, centreColumn + reach); column += 1) {
      const index: number = row * grid.columns + column;
      if (cells[index] === 1) continue;
      const dx: number = (column + 0.5) * grid.cellSize - centre.x;
      const dz: number = (row + 0.5) * grid.cellSize - centre.z;
      if (Math.hypot(dx, dz) > EXPLORE.revealRadius) continue;
      cells[index] = 1;
      changed = true;
    }
  }
  if (changed) {
    hero.exploredRevision += 1;
    ENCODED.delete(cells);
  }
  return changed;
}

export function shiftExplored(world: World, by: ReadonlyVec2, hero: PlayerState = world.player): void {
  const grid: ExploreGrid = exploreGrid(world.zone);
  const known: Uint8Array | undefined = hero.explored[world.zone.id];
  if (known === undefined) return;
  const columns: number = Math.round(by.x / grid.cellSize);
  const rows: number = Math.round(by.z / grid.cellSize);
  if (columns === 0 && rows === 0) return;
  const moved: Uint8Array = new Uint8Array(known.length);
  for (let row: number = Math.max(0, rows); row < Math.min(grid.rows, grid.rows + rows); row += 1) {
    for (let column: number = Math.max(0, columns); column < Math.min(grid.columns, grid.columns + columns); column += 1) {
      moved[row * grid.columns + column] = known[(row - rows) * grid.columns + (column - columns)] ?? 0;
    }
  }
  hero.explored[world.zone.id] = moved;
  hero.exploredRevision += 1;
}

export function stepExploration(world: World): void {
  for (const hero of partyMembers(world)) if (hero.alive && revealAround(world, hero.pos, hero)) world.events.push({ type: 'explored', hero: hero.id, zone: world.zone.id });
}

export function encodeExplored(cells: Uint8Array): string {
  const runs: number[] = [];
  let current: number = 0;
  let run: number = 0;
  for (const cell of cells) {
    if (cell === current) {
      run += 1;
      continue;
    }
    runs.push(run);
    current = cell;
    run = 1;
  }
  runs.push(run);
  return runs.join(EXPLORE.runSeparator);
}

const ENCODED: WeakMap<Uint8Array, string> = new WeakMap<Uint8Array, string>();

export function savedExplored(cells: Uint8Array): string {
  const known: string | undefined = ENCODED.get(cells);
  if (known !== undefined) return known;
  const text: string = encodeExplored(cells);
  ENCODED.set(cells, text);
  return text;
}

export function decodeExplored(text: unknown, size: number): Uint8Array | null {
  if (typeof text !== 'string' || text === '') return null;
  const cells: Uint8Array = new Uint8Array(size);
  let at: number = 0;
  let value: number = 0;
  for (const part of text.split(EXPLORE.runSeparator)) {
    const run: number = Number(part);
    if (!Number.isInteger(run) || run < 0 || at + run > size) return null;
    cells.fill(value, at, at + run);
    at += run;
    value = 1 - value;
  }
  return at === size ? cells : null;
}

export function exploredSize(zone: ZoneDef): number {
  const grid: ExploreGrid = exploreGrid(zone);
  return grid.columns * grid.rows;
}

function gridOf(columns: number, rows: number, cellSize: number): ExploreGrid {
  return { columns: Math.ceil((columns * cellSize) / EXPLORE.cellSize), rows: Math.ceil((rows * cellSize) / EXPLORE.cellSize), cellSize: EXPLORE.cellSize };
}

export function grownExplored(zone: ZoneDef, text: unknown): Uint8Array | null {
  if (zone.grewFrom === null) return null;
  const before: ExploreGrid = gridOf(zone.grewFrom.columns, zone.grewFrom.rows, zone.cellSize);
  const old: Uint8Array | null = decodeExplored(text, before.columns * before.rows);
  if (old === null) return null;
  const now: ExploreGrid = exploreGrid(zone);
  const cells: Uint8Array = new Uint8Array(now.columns * now.rows);
  for (let row: number = 0; row < before.rows; row += 1) cells.set(old.subarray(row * before.columns, (row + 1) * before.columns), row * now.columns);
  return cells;
}

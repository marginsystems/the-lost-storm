import type { ZoneDef } from '../../sim/content/types.ts';
import { zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { terrainNoise } from '../../sim/nav/terrain.ts';
import type { Work } from '../../sim/work.ts';
import type { GroundMargin } from './ground-margin.ts';
import { fringeShare } from './ground-spill.ts';
import type { NearestSample, SampleGrid } from './sample-reach.ts';
import { nearestSampleWork } from './sample-reach.ts';

export const GROUND_SINK = {
  width: 9,
  hold: 0.75,
  stand: 4,
  noise: 0.42,
  noiseScale: 0.21,
  nearDepth: 5,
  farDepth: 3,
  lowRise: 1.5,
  tallRise: 2.5,
  coverFrom: 0.8,
  borderReach: 24,
  borderSlope: 0.6,
  coverFull: 255,
  dropStep: 0.002,
} as const;

const SINK_SALT = 71;

export interface PlacedGrid extends SampleGrid {
  readonly left: number;
  readonly top: number;
}

function smooth(t: number): number {
  const c: number = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

export function endSamples(zone: ZoneDef, grid: SampleGrid, shown: Uint8Array, margin: GroundMargin): Uint8Array {
  const columns: number = zoneColumns(zone) + margin.left + margin.right;
  const rows: number = zoneRows(zone) + margin.top + margin.bottom;
  const size: number = zone.cellSize;
  const ends: Uint8Array = new Uint8Array(grid.columns * grid.rows);
  for (let row: number = -1; row <= rows; row += 1) {
    for (let column: number = -1; column <= columns; column += 1) {
      if (column >= 0 && row >= 0 && column < columns && row < rows && shown[row * columns + column] === 1) continue;
      const left: number = Math.max(0, Math.ceil((column * size) / grid.step));
      const right: number = Math.min(grid.columns - 1, Math.floor(((column + 1) * size) / grid.step));
      const top: number = Math.max(0, Math.ceil((row * size) / grid.step));
      const bottom: number = Math.min(grid.rows - 1, Math.floor(((row + 1) * size) / grid.step));
      for (let r: number = top; r <= bottom; r += 1) ends.fill(1, r * grid.columns + left, r * grid.columns + right + 1);
    }
  }
  return ends;
}

export function standingSamples(zone: ZoneDef, grid: PlacedGrid, floor: Uint8Array): Uint8Array {
  const standing: Uint8Array = floor.slice();
  const reach: number = GROUND_SINK.stand / grid.step;
  for (const prop of zone.props) {
    const middle: number = prop.x / grid.step + grid.left;
    const centre: number = prop.z / grid.step + grid.top;
    if (floor[Math.round(centre) * grid.columns + Math.round(middle)] === 1) continue;
    for (let row: number = Math.max(0, Math.ceil(centre - reach)); row <= Math.min(grid.rows - 1, centre + reach); row += 1) {
      for (let column: number = Math.max(0, Math.ceil(middle - reach)); column <= Math.min(grid.columns - 1, middle + reach); column += 1) {
        if (Math.hypot(column - middle, row - centre) <= reach) standing[row * grid.columns + column] = 1;
      }
    }
  }
  return standing;
}

export function standShare(toEnd: number, toFloor: number, x: number, z: number): number {
  const clear: number = Math.max(0, toFloor - GROUND_SINK.hold);
  if (clear === 0 || toEnd >= GROUND_SINK.width) return 1;
  const share: number = toEnd / Math.min(GROUND_SINK.width, toEnd + clear);
  const ragged: number = terrainNoise(x * GROUND_SINK.noiseScale, z * GROUND_SINK.noiseScale, SINK_SALT) * GROUND_SINK.noise;
  return fringeShare(1 - share, 1, ragged);
}

export function facingShare(dx: number, dz: number): number {
  const length: number = Math.hypot(dx, dz);
  return length === 0 ? 0.5 : smooth((1 + (dx + dz) / length) / 2);
}

export function outwardFacing(grid: SampleGrid, at: number, ending: number, source: number): number {
  const across = (from: number, to: number): number => (to % grid.columns) - (from % grid.columns);
  const down = (from: number, to: number): number => Math.floor(to / grid.columns) - Math.floor(from / grid.columns);
  if (ending !== at) return facingShare(across(at, ending), down(at, ending));
  const column: number = at % grid.columns;
  const row: number = Math.floor(at / grid.columns);
  const right: number = Number(column === grid.columns - 1) - Number(column === 0);
  const below: number = Number(row === grid.rows - 1) - Number(row === 0);
  return right === 0 && below === 0 ? facingShare(across(source, at), down(source, at)) : facingShare(right, below);
}

export function farKeep(rise: number, facing: number): number {
  return (1 - facing) * smooth((rise - GROUND_SINK.lowRise) / (GROUND_SINK.tallRise - GROUND_SINK.lowRise));
}

export interface EndPlace {
  readonly path: number;
  readonly toEnd: number;
  readonly share: number;
  readonly facing: number;
  readonly keep: number;
}

export function sunkHeight(height: number, place: EndPlace): number {
  const { path, toEnd, share, facing, keep } = place;
  const rise: number = height - path;
  const eased: number = smooth(toEnd / GROUND_SINK.width) * share;
  const kept: number = rise > 0 ? rise * (eased + (1 - eased) * keep) : rise;
  const gone: number = 1 - share;
  return path + kept - gone * (GROUND_SINK.farDepth + (GROUND_SINK.nearDepth * gone - GROUND_SINK.farDepth) * facing);
}

export function borderRise(toBorder: number): number {
  const near: number = toBorder / GROUND_SINK.borderReach;
  return near >= 1 ? Number.POSITIVE_INFINITY : (GROUND_SINK.borderSlope * toBorder) / (1 - near * near);
}

export function coverAt(share: number): number {
  return share >= GROUND_SINK.coverFrom ? 1 : smooth(share / GROUND_SINK.coverFrom);
}

export interface SunkEnds {
  readonly cover: Uint8Array;
  readonly drop: Uint16Array;
}

export function coverOf(ends: SunkEnds, at: number): number {
  return (ends.cover[at] ?? GROUND_SINK.coverFull) / GROUND_SINK.coverFull;
}

export function dropOf(ends: SunkEnds, at: number): number {
  return (ends.drop[at] ?? 0) * GROUND_SINK.dropStep;
}

export function* sinkEndsWork(zone: ZoneDef, grid: PlacedGrid, heights: Float32Array, floor: Uint8Array, shown: Uint8Array, margin: GroundMargin): Work<SunkEnds> {
  if ((zone.outside?.barrier ?? null) !== null) return { cover: new Uint8Array(0), drop: new Uint16Array(0) };
  const cover: Uint8Array = new Uint8Array(heights.length).fill(GROUND_SINK.coverFull);
  const drop: Uint16Array = new Uint16Array(heights.length);
  const ends: Uint8Array = endSamples(zone, grid, shown, margin);
  yield;
  const end: NearestSample = yield* nearestSampleWork(grid, GROUND_SINK.width, (at: number): boolean => ends[at] === 1);
  yield;
  const standing: Uint8Array = standingSamples(zone, grid, floor);
  const path: NearestSample = yield* nearestSampleWork(grid, Number.POSITIVE_INFINITY, (at: number): boolean => standing[at] === 1);
  yield;
  const right: number = zoneColumns(zone) * zone.cellSize;
  const bottom: number = zoneRows(zone) * zone.cellSize;
  for (let at: number = 0; at < heights.length; at += 1) {
    const column: number = at % grid.columns;
    if (column === 0) yield;
    const source: number = path.source[at] ?? -1;
    if (standing[at] === 1 || source < 0) continue;
    const x: number = (column - grid.left) * grid.step;
    const row: number = (at - column) / grid.columns;
    const z: number = (row - grid.top) * grid.step;
    const toBorder: number = Math.max(0, Math.min(right - x, bottom - z));
    const toEnd: number = end.reach[at] ?? 0;
    if (toEnd >= GROUND_SINK.width && toBorder >= GROUND_SINK.borderReach) continue;
    const level: number = heights[source] ?? 0;
    const before: number = heights[at] ?? 0;
    const height: number = Math.min(before, level + borderRise(toBorder));
    const settle = (sunk: number): void => {
      heights[at] = sunk;
      drop[at] = Math.round((before - sunk) / GROUND_SINK.dropStep);
    };
    if (toEnd >= GROUND_SINK.width) {
      settle(height);
      continue;
    }
    const facing: number = outwardFacing(grid, at, end.source[at] ?? at, source);
    const keep: number = farKeep(height - level, facing);
    const stands: number = standShare(toEnd, path.reach[at] ?? 0, x, z);
    const share: number = stands + (1 - stands) * keep;
    settle(sunkHeight(height, { path: level, toEnd, share, facing, keep }));
    cover[at] = Math.round(coverAt(share) * GROUND_SINK.coverFull);
  }
  return { cover, drop };
}

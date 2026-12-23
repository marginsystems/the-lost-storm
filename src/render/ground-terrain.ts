import type { TerrainBlend, ZoneTerrain } from '../../sim/content/terrain-types.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { distanceToCell, isFloorCell, tileAtCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import type { NoiseLattice, TerrainCell, TerrainMap } from '../../sim/nav/terrain.ts';
import { zoneCache, type ZoneCache } from '../../sim/zone-cache.ts';
import { latticeNoise, noiseLattice, rampAt, terrainCell, terrainMap, terrainNoise, tileHeight } from '../../sim/nav/terrain.ts';
import type { Work } from '../../sim/work.ts';
import { drained } from '../../sim/work.ts';
import type { Batch } from './ground.ts';
import type { GroundMargin } from './ground-margin.ts';
import { groundMargin, NO_MARGIN } from './ground-margin.ts';
import type { SunkEnds } from './ground-sink.ts';
import { coverOf, dropOf, sinkEndsWork } from './ground-sink.ts';
import { fringeShare, spreadsOnto } from './ground-spill.ts';
import { caveWallLook } from './cave-wall-look.ts';
import { nearestSampleWork } from './sample-reach.ts';
import { liftAt } from './terrain-lift.ts';
import type { CornerAlphas, FloorStack } from './floor-stack.ts';
import { floorQuad } from './floor-stack.ts';

export const GROUND_TERRAIN = {
  step: 0.5,
  steep: 0.9,
  bump: 0.05,
  bumpScale: 0.6,
  rock: 1.4,
  rockScale: 0.22,
  rockFine: 0.35,
  rockFineScale: 0.9,
  jitter: 0.32,
  jitterScale: 0.7,
  overhang: 0.05,
  blendSoft: 0.34,
  latticeFrom: 3,
  blendLift: 0.012,
  shadeScale: 0.09,
  shadeDepth: 0.3,
  footReach: 2,
  footShade: 0.5,
  faceTop: 0.78,
  faceFoot: 0.32,
  outsideShade: 0.72,
  backdropReach: 28,
  behindWall: 5,
  walledReach: 1,
  walledLip: 0.12,
  walledFall: 0.9,
  fringeReach: 1.9,
  fringeNoise: 0.38,
  fringeNoiseScale: 0.45,
  fringeLeast: 0.01,
  blendLeast: 0.01,
  nearNoise: 0.45,
  nearNoiseScale: 0.35,
} as const;

const TERRAIN_SALT = { bump: 5, broad: 6, fine: 7, fringe: 51, near: 61 } as const;
const FRINGE_CAP: number = Math.fround(GROUND_TERRAIN.fringeReach);

export interface Field extends SunkEnds {
  readonly columns: number;
  readonly rows: number;
  readonly left: number;
  readonly top: number;
  readonly margin: GroundMargin;
  readonly heights: Float32Array;
  readonly floor: Uint8Array;
  readonly surfaces: readonly string[];
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function smooth(t: number): number {
  const c: number = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function narrowBank(zone: ZoneDef, column: number, row: number): boolean {
  const left: boolean = isFloorCell(zone, column - 1, row);
  const right: boolean = isFloorCell(zone, column + 1, row);
  if ((left && (right || isFloorCell(zone, column + 2, row))) || (right && isFloorCell(zone, column - 2, row))) return true;
  const up: boolean = isFloorCell(zone, column, row - 1);
  const down: boolean = isFloorCell(zone, column, row + 1);
  return (up && (down || isFloorCell(zone, column, row + 2))) || (down && isFloorCell(zone, column, row - 2));
}

function groundBehindWall(zone: ZoneDef, cell: TerrainCell, x: number, z: number): number {
  let least: number = Number.POSITIVE_INFINITY;
  let height: number = tileHeight(zone, cell.column, cell.row, x, z) - zone.floorHeight - GROUND_TERRAIN.behindWall;
  for (let row: number = cell.row - 1; row <= cell.row + 1; row += 1) {
    for (let column: number = cell.column - 1; column <= cell.column + 1; column += 1) {
      const reach: number = isFloorCell(zone, column, row) ? distanceToCell(x, z, column, row, zone.cellSize) : Number.POSITIVE_INFINITY;
      if (reach >= least) continue;
      least = reach;
      height = tileHeight(zone, column, row, x, z) - zone.floorHeight - GROUND_TERRAIN.walledLip - reach * GROUND_TERRAIN.walledFall;
    }
  }
  return height;
}

interface GroundNoise {
  readonly bump: NoiseLattice;
  readonly broad: NoiseLattice;
  readonly fine: NoiseLattice;
}

function groundNoise(zone: ZoneDef): GroundNoise {
  const width: number = zoneColumns(zone) * zone.cellSize;
  const depth: number = zoneRows(zone) * zone.cellSize;
  const scaled = (scale: number, salt: number): NoiseLattice => noiseLattice(width * scale, depth * scale, 1, salt);
  return { bump: scaled(GROUND_TERRAIN.bumpScale, TERRAIN_SALT.bump), broad: scaled(GROUND_TERRAIN.rockScale, TERRAIN_SALT.broad), fine: scaled(GROUND_TERRAIN.rockFineScale, TERRAIN_SALT.fine) };
}

function noiseAt(lattice: NoiseLattice | null, x: number, z: number, salt: number): number {
  return lattice === null ? terrainNoise(x, z, salt) : latticeNoise(lattice, x, z);
}

function groundHeight(zone: ZoneDef, cell: TerrainCell, floor: boolean, x: number, z: number, noise: GroundNoise | null = null): number {
  const base: number = tileHeight(zone, cell.column, cell.row, x, z) - zone.floorHeight;
  if (floor) return base - (rampAt(zone, cell.column, cell.row) ? 0 : (GROUND_TERRAIN.bump * (noiseAt(noise?.bump ?? null, x * GROUND_TERRAIN.bumpScale, z * GROUND_TERRAIN.bumpScale, TERRAIN_SALT.bump) + 1)) / 2);
  if (caveWallLook(zone) !== null) return groundBehindWall(zone, cell, x, z);
  const broad: number = (noiseAt(noise?.broad ?? null, x * GROUND_TERRAIN.rockScale, z * GROUND_TERRAIN.rockScale, TERRAIN_SALT.broad) + 1) / 2;
  const fine: number = noiseAt(noise?.fine ?? null, x * GROUND_TERRAIN.rockFineScale, z * GROUND_TERRAIN.rockFineScale, TERRAIN_SALT.fine);
  const rock: number = GROUND_TERRAIN.rock * broad + GROUND_TERRAIN.rockFine * fine;
  const lip: number = narrowBank(zone, cell.column, cell.row) ? 0.88 + 0.24 * fine + 0.36 * broad : 0;
  return base + (lip > 0 ? Math.max(lip, rock) : rock);
}

export function drawnGround(zone: ZoneDef, x: number, z: number): number {
  const cell: TerrainCell = terrainCell(zone, x, z);
  return groundHeight(zone, cell, isFloorCell(zone, cell.column, cell.row), x, z);
}

export function sampleField(zone: ZoneDef): Field {
  return drained(sampleFieldWork(zone));
}

function* sampleFieldWork(zone: ZoneDef): Work<Field> {
  const step: number = GROUND_TERRAIN.step;
  const reach: number = terrainReach(zone);
  const margin: GroundMargin = groundMargin(zone, reach);
  const left: number = Math.round((margin.left * zone.cellSize) / step);
  const top: number = Math.round((margin.top * zone.cellSize) / step);
  const columns: number = Math.round(((zoneColumns(zone) + margin.left + margin.right) * zone.cellSize) / step) + 1;
  const rows: number = Math.round(((zoneRows(zone) + margin.top + margin.bottom) * zone.cellSize) / step) + 1;
  const heights: Float32Array = new Float32Array(columns * rows);
  const floor: Uint8Array = new Uint8Array(columns * rows);
  const surfaces: string[] = [];
  const noise: GroundNoise = groundNoise(zone);
  for (let row: number = 0; row < rows; row += 1) {
    yield;
    for (let column: number = 0; column < columns; column += 1) {
      const x: number = (column - left) * step;
      const z: number = (row - top) * step;
      const cell: TerrainCell = terrainCell(zone, x, z);
      const solid: boolean = isFloorCell(zone, cell.column, cell.row);
      const index: number = row * columns + column;
      heights[index] = groundHeight(zone, cell, solid, x, z, noise);
      floor[index] = solid ? 1 : 0;
      surfaces.push(solid ? (zone.floors[tileAtCell(zone, cell.column, cell.row)] ?? '') : '');
    }
  }
  const ends: SunkEnds = yield* sinkEndsWork(zone, { columns, rows, step, left, top }, heights, floor, shownTiles(zone, reach, margin), margin);
  return { columns, rows, left, top, margin, heights, floor, surfaces, ...ends };
}

const FIELDS: ZoneCache<Field> = zoneCache<Field>('ground field');

export function groundField(zone: ZoneDef): Field {
  return drained(groundFieldWork(zone));
}

function* groundFieldWork(zone: ZoneDef): Work<Field> {
  const known: Field | undefined = FIELDS.get(zone);
  if (known !== undefined) return known;
  const made: Field = yield* sampleFieldWork(zone);
  FIELDS.set(zone, made);
  return made;
}

export function sampleAt(field: Pick<Field, 'columns' | 'left' | 'top'>, x: number, z: number): number {
  return (Math.floor(z / GROUND_TERRAIN.step) + field.top) * field.columns + Math.floor(x / GROUND_TERRAIN.step) + field.left;
}

export function sunkBy(zone: ZoneDef, x: number, z: number): number {
  if (zone.terrain === null || zone.terrain.rough === null) return 0;
  const field: Field = groundField(zone);
  const first: number = sampleAt(field, x, z);
  const sinks: boolean = [first, first + 1, first + field.columns, first + field.columns + 1].some((at: number): boolean => dropOf(field, at) > 0);
  return sinks ? Math.max(0, liftAt(zone, x, z) - fieldHeight(field, x, z)) : 0;
}

export function terrainReach(zone: ZoneDef): number {
  if (caveWallLook(zone) !== null) return GROUND_TERRAIN.walledReach;
  return Math.ceil(Math.max(zone.outside?.reach ?? 2, GROUND_TERRAIN.backdropReach / zone.cellSize));
}

export function shownTiles(zone: ZoneDef, reach: number, margin: GroundMargin = NO_MARGIN): Uint8Array {
  const columns: number = zoneColumns(zone) + margin.left + margin.right;
  const rows: number = zoneRows(zone) + margin.top + margin.bottom;
  const shown: Uint8Array = new Uint8Array(columns * rows);
  for (let row: number = 0; row < rows; row += 1) {
    for (let column: number = 0; column < columns; column += 1) {
      if (!isFloorCell(zone, column - margin.left, row - margin.top)) continue;
      for (let dr: number = -reach; dr <= reach; dr += 1) {
        for (let dc: number = -reach; dc <= reach; dc += 1) {
          const c: number = column + dc;
          const r: number = row + dr;
          if (c >= 0 && r >= 0 && c < columns && r < rows) shown[r * columns + c] = 1;
        }
      }
    }
  }
  return shown;
}

type TileHit = (column: number, row: number) => boolean;

function nearTile(zone: ZoneDef, hit: TileHit, x: number, z: number, reach: number): number {
  const size: number = zone.cellSize;
  const span: number = Math.ceil(reach / size);
  const column: number = Math.floor(x / size);
  const row: number = Math.floor(z / size);
  let best: number = Number.POSITIVE_INFINITY;
  for (let dr: number = -span; dr <= span; dr += 1) {
    for (let dc: number = -span; dc <= span; dc += 1) {
      const c: number = column + dc;
      const r: number = row + dr;
      if (!hit(c, r)) continue;
      best = Math.min(best, Math.hypot(Math.max(c * size - x, 0, x - (c + 1) * size), Math.max(r * size - z, 0, z - (r + 1) * size)));
    }
  }
  return best;
}

function markHit(zone: ZoneDef, mark: string): TileHit {
  if (mark !== '/') return (column: number, row: number): boolean => tileAtCell(zone, column, row) === mark;
  const map: TerrainMap | null = terrainMap(zone);
  if (map === null) return (): boolean => false;
  return (column: number, row: number): boolean => map.surfaces[row * map.columns + column]?.kind === 'ramp';
}

function signedNear(zone: ZoneDef, mark: string, x: number, z: number, reach: number): number {
  const hit: TileHit = markHit(zone, mark);
  const outside: number = nearTile(zone, hit, x, z, reach);
  if (outside > 0) return outside;
  const inside: number = nearTile(zone, (column: number, row: number): boolean => !hit(column, row), x, z, reach);
  return Number.isFinite(inside) ? -inside : -reach;
}

export function blendLattice(zone: ZoneDef, blend: TerrainBlend, salt: number): NoiseLattice | null {
  if (blend.scale < GROUND_TERRAIN.latticeFrom) return null;
  return noiseLattice(zoneColumns(zone) * zone.cellSize, zoneRows(zone) * zone.cellSize, blend.scale, 11 + salt);
}

export function blendShare(zone: ZoneDef, blend: TerrainBlend, salt: number, x: number, z: number, lattice: NoiseLattice | null = null): number {
  const field: number = ((lattice === null ? terrainNoise(x / blend.scale, z / blend.scale, 11 + salt) : latticeNoise(lattice, x, z)) + 1) / 2;
  const mask: number = smooth((field - (1 - blend.cover)) / GROUND_TERRAIN.blendSoft + 0.5);
  if (blend.near === null || mask === 0) return mask;
  const ragged: number = terrainNoise(x * GROUND_TERRAIN.nearNoiseScale, z * GROUND_TERRAIN.nearNoiseScale, TERRAIN_SALT.near + salt) * GROUND_TERRAIN.nearNoise;
  return mask * smooth(1 - signedNear(zone, blend.near, x, z, blend.reach) / blend.reach + ragged);
}

interface Vertex {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly shade: number;
}

function heightOf(field: Field, column: number, row: number): number {
  const c: number = clamp(column, 0, field.columns - 1);
  const r: number = clamp(row, 0, field.rows - 1);
  return field.heights[r * field.columns + c] ?? 0;
}

export function fieldHeight(field: Field, x: number, z: number): number {
  const u: number = x / GROUND_TERRAIN.step + field.left;
  const v: number = z / GROUND_TERRAIN.step + field.top;
  const column: number = Math.floor(u);
  const row: number = Math.floor(v);
  const fu: number = u - column;
  const fv: number = v - row;
  const near: number = heightOf(field, column, row) * (1 - fu) + heightOf(field, column + 1, row) * fu;
  const far: number = heightOf(field, column, row + 1) * (1 - fu) + heightOf(field, column + 1, row + 1) * fu;
  return near * (1 - fv) + far * fv;
}

function vertexAt(field: Field, column: number, row: number): Vertex {
  const step: number = GROUND_TERRAIN.step;
  const here: number = heightOf(field, column, row);
  const gx: number = (heightOf(field, column + 1, row) - heightOf(field, column - 1, row)) / (2 * step);
  const gz: number = (heightOf(field, column, row + 1) - heightOf(field, column, row - 1)) / (2 * step);
  const length: number = Math.hypot(gx, 1, gz);
  const steepness: number = smooth((Math.hypot(gx, gz) * step) / GROUND_TERRAIN.steep);
  const x0: number = (column - field.left) * step;
  const z0: number = (row - field.top) * step;
  const slope: number = Math.max(Math.hypot(gx, gz), Number.EPSILON);
  const push: number = GROUND_TERRAIN.jitter * steepness;
  const along: number = push * terrainNoise(x0 * GROUND_TERRAIN.jitterScale, z0 * GROUND_TERRAIN.jitterScale + here, 21);
  const uphill: number = (push * (terrainNoise(x0 * GROUND_TERRAIN.jitterScale + here, z0 * GROUND_TERRAIN.jitterScale, 22) + 1)) / 2;
  const pushedX: number = x0 + (gx * uphill - gz * along) / slope;
  const pushedZ: number = z0 + (gz * uphill + gx * along) / slope;
  const slid: boolean = field.floor[row * field.columns + column] !== 1 && fieldHeight(field, pushedX, pushedZ) >= here - GROUND_TERRAIN.overhang;
  const x: number = slid ? pushedX : x0;
  const z: number = slid ? pushedZ : z0;
  let above: number = 0;
  for (let dr: number = -GROUND_TERRAIN.footReach; dr <= GROUND_TERRAIN.footReach; dr += 1) {
    for (let dc: number = -GROUND_TERRAIN.footReach; dc <= GROUND_TERRAIN.footReach; dc += 1) above = Math.max(above, heightOf(field, column + dc, row + dr) - here);
  }
  const foot: number = 1 - (1 - GROUND_TERRAIN.footShade) * smooth(above / GROUND_TERRAIN.steep - 0.5);
  const macro: number = 1 - GROUND_TERRAIN.shadeDepth * (terrainNoise(x0 * GROUND_TERRAIN.shadeScale, z0 * GROUND_TERRAIN.shadeScale, 31) + 1) / 2;
  return { x, y: here, z, nx: -gx / length, ny: 1 / length, nz: -gz / length, shade: foot * macro };
}

function pushVertex(batch: Batch, vertex: Vertex, u: number, v: number, shade: number, alpha: number, lift: number): void {
  batch.positions.push(vertex.x, vertex.y + lift, vertex.z);
  batch.normals.push(vertex.nx, vertex.ny, vertex.nz);
  batch.uvs.push(u, v);
  batch.colors.push(shade, shade, shade, alpha);
}

function quad(batch: Batch, corners: readonly [Vertex, Vertex, Vertex, Vertex], uvs: readonly number[], shades: readonly number[], alphas: readonly number[], lift: number): void {
  const base: number = batch.positions.length / 3;
  corners.forEach((vertex: Vertex, index: number): void => pushVertex(batch, vertex, uvs[index * 2] ?? 0, uvs[index * 2 + 1] ?? 0, shades[index] ?? 1, alphas[index] ?? 1, lift));
  batch.indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
}

export type GroundLayer = 'solid' | 'fringe' | 'overlay' | 'bed';

export interface TerrainBatches {
  batchFor(surface: string, layer: GroundLayer): Batch;
  floor?(solids: readonly string[], fringes: readonly string[], blends: readonly string[]): FloorStack | null;
}

function cornerAlphas(values: readonly number[]): CornerAlphas {
  return [values[0] ?? 0, values[1] ?? 0, values[2] ?? 0, values[3] ?? 0];
}

export type SpillOf = (surface: string) => number;

type SurfaceField = Pick<Field, 'columns' | 'rows' | 'surfaces'>;

function quadSurface(field: SurfaceField, corner: number): string {
  for (const at of [corner, corner + 1, corner + field.columns, corner + field.columns + 1]) {
    const surface: string = field.surfaces[at] ?? '';
    if (surface !== '') return surface;
  }
  return '';
}

function* surfaceSeedsWork(field: SurfaceField, wanted: readonly string[]): Work<Map<string, Uint8Array>> {
  const seeds: Map<string, Uint8Array> = new Map<string, Uint8Array>(wanted.map((id: string): [string, Uint8Array] => [id, new Uint8Array(field.surfaces.length)]));
  for (let row: number = 0; row < field.rows - 1; row += 1) {
    yield;
    for (let column: number = 0; column < field.columns - 1; column += 1) {
      const corner: number = row * field.columns + column;
      const seeded: Uint8Array | undefined = seeds.get(quadSurface(field, corner));
      if (seeded === undefined) continue;
      seeded[corner] = 1;
      seeded[corner + 1] = 1;
      seeded[corner + field.columns] = 1;
      seeded[corner + field.columns + 1] = 1;
    }
  }
  return seeds;
}

export function surfaceReach(field: Field, surface: string, cap: number): Float32Array {
  return seededReach(field, drained(surfaceSeedsWork(field, [surface])).get(surface), cap);
}

function seededReach(field: Field, seeded: Uint8Array | undefined, cap: number): Float32Array {
  return drained(nearestSampleWork({ columns: field.columns, rows: field.rows, step: GROUND_TERRAIN.step }, cap, (at: number): boolean => seeded?.[at] === 1)).reach;
}

export interface SurfaceFringe {
  readonly surface: string;
  readonly reach: Float32Array;
}

export function surfaceFringes(field: Field, spill: SpillOf): SurfaceFringe[] {
  return drained(surfaceFringesWork(field, spill));
}

function* surfaceFringesWork(field: Field, spill: SpillOf): Work<SurfaceFringe[]> {
  const present: string[] = [...new Set(field.surfaces)].filter((id: string): boolean => id !== '');
  const spreading: string[] = present.filter((id: string): boolean => present.some((own: string): boolean => spreadsOnto({ id, spill: spill(id) }, { id: own, spill: spill(own) })));
  const seeds: Map<string, Uint8Array> = yield* surfaceSeedsWork(field, spreading);
  const found: SurfaceFringe[] = [];
  for (const surface of spreading) {
    yield;
    found.push({ surface, reach: seededReach(field, seeds.get(surface), FRINGE_CAP) });
  }
  return found;
}

export function fringeAt(distance: number, x: number, z: number): number {
  if (distance >= FRINGE_CAP) return 0;
  const ragged: number = terrainNoise(x * GROUND_TERRAIN.fringeNoiseScale, z * GROUND_TERRAIN.fringeNoiseScale, TERRAIN_SALT.fringe) * GROUND_TERRAIN.fringeNoise;
  return fringeShare(distance, GROUND_TERRAIN.fringeReach, ragged);
}

interface GroundSample {
  readonly vertex: Vertex;
  readonly cover: number;
}

type SampleAt = (column: number, row: number) => GroundSample;

function coverLayer(covers: readonly number[]): GroundLayer {
  return covers.every((cover: number): boolean => cover === 1) ? 'solid' : 'bed';
}

function backdropTile(batchFor: (layer: GroundLayer) => Batch, sample: SampleAt, x: number, z: number, size: number, detailed: Uint8Array, tile: number, columns: number): void {
  const ring: GroundSample[] = [];
  const edge = (c: number, r: number, dx: number, dz: number, neighbour: number): void => {
    const stride = detailed[neighbour] === 1 ? 1 : size;
    for (let i = 0; i < size; i += stride) ring.push(sample(c + dx * i, r + dz * i));
  };
  edge(x, z, 0, 1, tile - 1);
  edge(x, z + size, 1, 0, tile + columns);
  edge(x + size, z + size, 0, -1, tile + 1);
  edge(x + size, z, -1, 0, tile - columns);
  const centre: GroundSample = sample(x + Math.floor(size / 2), z + Math.floor(size / 2));
  const batch: Batch = batchFor(coverLayer([centre, ...ring].map((entry: GroundSample): number => entry.cover)));
  const base = batch.positions.length / 3;
  const add = (entry: GroundSample): void => pushVertex(batch, entry.vertex, entry.vertex.x, entry.vertex.z, entry.vertex.shade * GROUND_TERRAIN.outsideShade, entry.cover, 0);
  add(centre);
  for (const [i, entry] of ring.entries()) {
    add(entry);
    batch.indices.push(base, base + 1 + i, base + 1 + ((i + 1) % ring.length));
  }
}

const NO_SPILL: SpillOf = (): number => 0;

export function buildTerrainGround(zone: ZoneDef, batches: TerrainBatches, spill: SpillOf = NO_SPILL): void {
  drained(terrainGroundWork(zone, batches, spill));
}

export function* terrainGroundWork(zone: ZoneDef, batches: TerrainBatches, spill: SpillOf): Work {
  const terrain: ZoneTerrain | null = zone.terrain;
  if (terrain === null) return;
  const field: Field = yield* groundFieldWork(zone);
  const shown: Uint8Array = shownTiles(zone, terrainReach(zone), field.margin);
  const detailed: Uint8Array = shownTiles(zone, Math.ceil(zone.outside?.reach ?? 2), field.margin);
  const tileColumns: number = zoneColumns(zone) + field.margin.left + field.margin.right;
  const step: number = GROUND_TERRAIN.step;
  const perTile: number = zone.cellSize / step;
  const bed: string = zone.outside?.surface ?? terrain.cliff;
  const fringes: SurfaceFringe[] = yield* surfaceFringesWork(field, spill);
  const lattices: (NoiseLattice | null)[] = terrain.blends.map((blend: TerrainBlend, salt: number): NoiseLattice | null => blendLattice(zone, blend, salt));
  const solids: string[] = [...new Set([...field.surfaces.filter((id: string): boolean => id !== ''), bed])];
  const stack: FloorStack | null = batches.floor?.(solids, fringes.map((fringe: SurfaceFringe): string => fringe.surface), terrain.blends.map((blend: TerrainBlend): string => blend.surface)) ?? null;
  const vertices: (Vertex | undefined)[] = Array.from({ length: field.columns * field.rows }, (): undefined => undefined);
  const vertex = (column: number, row: number): Vertex => {
    const key: number = row * field.columns + column;
    const known: Vertex | undefined = vertices[key];
    if (known !== undefined) return known;
    const made: Vertex = vertexAt(field, column, row);
    vertices[key] = made;
    return made;
  };
  const sample = (column: number, row: number): GroundSample => ({ vertex: vertex(column, row), cover: coverOf(field, row * field.columns + column) });
  const shares: readonly Float64Array[] = terrain.blends.map((): Float64Array => new Float64Array(field.columns * field.rows).fill(Number.NaN));
  const shareAt = (blend: TerrainBlend, salt: number, at: number, entry: Vertex): number => {
    const known: number = shares[salt]?.[at] ?? Number.NaN;
    if (!Number.isNaN(known)) return known;
    const made: number = blendShare(zone, blend, salt, entry.x, entry.z, lattices[salt] ?? null);
    const kept: Float64Array | undefined = shares[salt];
    if (kept !== undefined) kept[at] = made;
    return made;
  };
  for (let row: number = 0; row < field.rows - 1; row += 1) {
    yield;
    for (let column: number = 0; column < field.columns - 1; column += 1) {
      const tile: number = Math.floor(row / perTile) * tileColumns + Math.floor(column / perTile);
      if (shown[tile] !== 1) continue;
      if (detailed[tile] !== 1 && perTile > 1 && Number.isInteger(perTile)) {
        if (column % perTile === 0 && row % perTile === 0) {
          backdropTile((layer: GroundLayer): Batch => batches.batchFor(bed, layer), sample, column, row, perTile, detailed, tile, tileColumns);
        }
        continue;
      }
      const corners: [Vertex, Vertex, Vertex, Vertex] = [vertex(column, row), vertex(column + 1, row), vertex(column, row + 1), vertex(column + 1, row + 1)];
      const ys: number[] = corners.map((entry: Vertex): number => entry.y);
      const low: number = Math.min(...ys);
      const high: number = Math.max(...ys);
      const index: number = row * field.columns + column;
      const at: readonly number[] = [index, index + 1, index + field.columns, index + field.columns + 1];
      const floors: number = at.filter((spot: number): boolean => field.floor[spot] === 1).length;
      const covers: number[] = at.map((spot: number): number => (floors > 0 ? 1 : coverOf(field, spot)));
      const relief: number[] = at.map((spot: number): number => (field.heights[spot] ?? 0) + dropOf(field, spot));
      const layer: GroundLayer = coverLayer(covers);
      if (Math.min(high - low, Math.max(...relief) - Math.min(...relief)) > GROUND_TERRAIN.steep) {
        const gx: number = corners[1].y + corners[3].y - corners[0].y - corners[2].y;
        const gz: number = corners[2].y + corners[3].y - corners[0].y - corners[1].y;
        const span: number = Math.max(Math.hypot(gx, gz), Number.EPSILON);
        const uvs: number[] = corners.flatMap((entry: Vertex): number[] => [(-gz * entry.x + gx * entry.z) / span, entry.y]);
        const shades: number[] = corners.map((entry: Vertex): number => (GROUND_TERRAIN.faceFoot + (GROUND_TERRAIN.faceTop - GROUND_TERRAIN.faceFoot) * smooth((entry.y - low) / (high - low))) * entry.shade);
        quad(batches.batchFor(terrain.cliff, layer), corners, uvs, shades, covers, 0);
        continue;
      }
      const uvs: number[] = corners.flatMap((entry: Vertex): number[] => [entry.x, entry.z]);
      const shades: number[] = corners.map((entry: Vertex): number => entry.shade);
      if (floors === 0) {
        quad(batches.batchFor(bed, layer), corners, uvs, shades.map((shade: number): number => shade * GROUND_TERRAIN.outsideShade), covers, 0);
        continue;
      }
      const own: string = quadSurface(field, index);
      const surface: string = own === '' ? bed : own;
      if (stack !== null) {
        const fringeAlphas: (CornerAlphas | null)[] = fringes.map((fringe: SurfaceFringe): CornerAlphas | null => {
          if (!spreadsOnto({ id: fringe.surface, spill: spill(fringe.surface) }, { id: surface, spill: spill(surface) })) return null;
          const distances: number[] = at.map((spot: number): number => fringe.reach[spot] ?? FRINGE_CAP);
          if (Math.min(...distances) >= FRINGE_CAP) return null;
          const alphas: number[] = corners.map((entry: Vertex, corner: number): number => fringeAt(distances[corner] ?? FRINGE_CAP, entry.x, entry.z));
          return alphas.every((alpha: number): boolean => alpha <= GROUND_TERRAIN.fringeLeast) ? null : cornerAlphas(alphas);
        });
        const blendAlphas: (CornerAlphas | null)[] = terrain.blends.map((blend: TerrainBlend, salt: number): CornerAlphas | null => {
          const alphas: number[] = corners.map((entry: Vertex, corner: number): number => shareAt(blend, salt, at[corner] ?? index, entry));
          return alphas.every((alpha: number): boolean => alpha <= GROUND_TERRAIN.blendLeast) ? null : cornerAlphas(alphas);
        });
        if (floorQuad(stack, corners, uvs, shades, surface, fringeAlphas, blendAlphas)) continue;
      }
      quad(batches.batchFor(surface, 'solid'), corners, uvs, shades, [1, 1, 1, 1], 0);
      for (const fringe of fringes) {
        if (!spreadsOnto({ id: fringe.surface, spill: spill(fringe.surface) }, { id: surface, spill: spill(surface) })) continue;
        const distances: number[] = at.map((spot: number): number => fringe.reach[spot] ?? FRINGE_CAP);
        if (Math.min(...distances) >= FRINGE_CAP) continue;
        const alphas: number[] = corners.map((entry: Vertex, corner: number): number => fringeAt(distances[corner] ?? FRINGE_CAP, entry.x, entry.z));
        if (alphas.every((alpha: number): boolean => alpha <= GROUND_TERRAIN.fringeLeast)) continue;
        quad(batches.batchFor(fringe.surface, 'fringe'), corners, uvs, shades, alphas, GROUND_TERRAIN.blendLift);
      }
      terrain.blends.forEach((blend: TerrainBlend, salt: number): void => {
        const alphas: number[] = corners.map((entry: Vertex, corner: number): number => shareAt(blend, salt, at[corner] ?? index, entry));
        if (alphas.every((alpha: number): boolean => alpha <= GROUND_TERRAIN.blendLeast)) return;
        quad(batches.batchFor(blend.surface, 'overlay'), corners, uvs, shades, alphas, GROUND_TERRAIN.blendLift * (salt + 2));
      });
    }
  }
}

import { buildRim } from './ground-rim.ts';
import { CAUSEWAYS } from './causeway.ts';
import { shoreKit, STONE_ONLY, weatheredBank } from './shore-kits.ts';
import type { Material, WebGLRenderer } from 'three';
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, Uint16BufferAttribute } from 'three';
import type { ZoneDrift } from '../../sim/content/road-types.ts';
import { driftShown } from '../../sim/nav/drift.ts';
import type { Content, SurfaceDef, ZoneDef, ZoneProp } from '../../sim/content/types.ts';
import { distanceToCell, floorCells, isFloorCell, outsideCells, tileAtCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import type { FloorCell, OutsideCell } from '../../sim/nav/layout.ts';
import { metalSurface, surfaceMaterial } from './surfaces.ts';
import type { FloorStack, ShapedFloor } from './floor-stack.ts';
import { createFloorStack, shapedFloorWork } from './floor-stack.ts';
import type { LayeredFloor } from './layered-floor.ts';
import { compareFringes, GROUND_INDEX, layeredFloor } from './layered-floor.ts';
import { coverTile, tileFloorStack } from './tile-floor.ts';
import type { ShareAt, TilePoint } from './tile-floor.ts';
import { buildCliffs } from './ground-cliffs.ts';
import type { GroundCells, GroundInCells } from './ground-runs.ts';
import { GROUND_RUNS, entirelyBelow, groundCellsWork, groundInView, groundWhenSeen, orderedGroundWork, trimOverlayWork } from './ground-runs.ts';
import { terrainGroundWork } from './ground-terrain.ts';
import { tileLift } from './terrain-lift.ts';
import { wetGround } from './wet-ground.ts';
import type { FramePacer } from './paced-work.ts';
import { browserPacer, stepPaced } from './paced-work.ts';
import { patchZoneBounceMaterial } from './zone-bounce.ts';
import { patchZoneLightMaterial } from './zone-light-bake.ts';
import { fringeShare, spreadsOnto } from './ground-spill.ts';
import { blendedOutside, nearOpenGround, shelfFade } from './ground-edge.ts';
import type { SurfaceUse } from './surfaces.ts';
import type { GroundLayer } from './ground-terrain.ts';
import type { Work } from '../../sim/work.ts';
import { drained } from '../../sim/work.ts';
import { zoneCache, type ZoneCache } from '../../sim/zone-cache.ts';

export const GROUND = {
  divisions: 8,
  macroScale: 0.085,
  macroDepth: 0.48,
  detailScale: 0.42,
  detailDepth: 0.12,
  wallShade: 0.42,
  wallReach: 1.7,
  fringeReach: 1.9,
  pavingReach: 0.46,
  lipReach: 0.38,
  fringeNoise: 0.75,
  fringeNoiseScale: 0.9,
  outsideShade: 0.8,
  outsideLift: -0.015,
  foundationLift: -0.04,
  foundationShade: 0.34,
  foundationMargin: 80,
  overlayLift: 0.012,
  driftSink: 0.35,
  driftBedDepth: 0.03,
  openEdgeOverlap: 0.08,
  driftBedShade: 0.7,
  propShade: 0.36,
  propReach: 1.9,
} as const;

const GROUND_GRID = { spillMargin: 2 } as const;

export const GROUND_ORDER = { solid: 0, floor: 0.25, basin: 0.35, abyss: 0.4, fringe: 0.5, overlay: 1 } as const;

export interface Occluder {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export function occlusionAt(occluders: readonly Occluder[], x: number, z: number): number {
  let shade: number = 1;
  for (const occluder of occluders) {
    const reach: number = occluder.radius * GROUND.propReach;
    const dx: number = x - occluder.x;
    if (dx > reach || dx < -reach) continue;
    const dz: number = z - occluder.z;
    if (dz > reach || dz < -reach) continue;
    const near: number = 1 - smooth(Math.hypot(dx, dz) / reach);
    shade = Math.min(shade, 1 - (1 - GROUND.propShade) * near);
  }
  return shade;
}

export interface Batch {
  readonly positions: number[];
  readonly normals: number[];
  readonly uvs: number[];
  readonly colors: number[];
  readonly indices: number[];
}

export interface ShapedBatch {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly colors: Float32Array;
  readonly indices: Uint32Array;
  readonly wideIndices: boolean;
}

export function shapedBatch(batch: Batch): ShapedBatch {
  const indices: Uint32Array = Uint32Array.from(batch.indices);
  let widest: number = 0;
  for (const index of indices) widest = Math.max(widest, index);
  return {
    positions: Float32Array.from(batch.positions),
    normals: Float32Array.from(batch.normals),
    uvs: Float32Array.from(batch.uvs),
    colors: Float32Array.from(batch.colors),
    indices,
    wideIndices: widest >= GROUND_INDEX.narrowLimit,
  };
}

export interface SeenBatch extends ShapedBatch {
  readonly cells: GroundCells | null;
}

function* shapedBatchesWork(batches: ReadonlyMap<string, Batch>): Work<ReadonlyMap<string, ShapedBatch>> {
  const shaped: Map<string, ShapedBatch> = new Map<string, ShapedBatch>();
  for (const [surface, batch] of batches) {
    yield;
    shaped.set(surface, shapedBatch(batch));
  }
  return shaped;
}

function* seenBatchesWork(batches: ReadonlyMap<string, Batch>, layer: GroundLayer): Work<ReadonlyMap<string, SeenBatch>> {
  const seen: Map<string, SeenBatch> = new Map<string, SeenBatch>();
  for (const [surface, batch] of yield* shapedBatchesWork(batches)) {
    let shaped: SeenBatch = { ...batch, cells: null };
    if (batch.indices.length >= GROUND_RUNS.least * 3) {
      const shape = layer === 'solid' ? groundCellsWork : orderedGroundWork;
      const { indices, cells }: GroundInCells = yield* shape(batch.positions, batch.indices);
      shaped = { ...batch, indices, cells };
    }
    if (layer === 'fringe' || layer === 'overlay') {
      const indices = yield* trimOverlayWork(shaped.indices, shaped.colors, shaped.cells);
      if (indices !== shaped.indices) shaped = { ...shaped, indices };
    }
    seen.set(surface, shaped);
  }
  return seen;
}

export interface Grow {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const NO_GROW: Grow = { left: 0, top: 0, right: 0, bottom: 0 };

export function growAt(zone: ZoneDef, column: number, row: number): Grow {
  if (zone.walls !== null) return NO_GROW;
  const own: ZoneDrift | null = driftAt(zone, column, row);
  const edge = (dc: number, dr: number): number => (isFloorCell(zone, column + dc, row + dr) && driftAt(zone, column + dc, row + dr) === own ? 0 : GROUND.openEdgeOverlap);
  return { left: edge(-1, 0), top: edge(0, -1), right: edge(1, 0), bottom: edge(0, 1) };
}

interface Corner {
  index: number | null;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly shade: number;
  readonly alpha: number;
}

export interface DriftGround {
  readonly drift: ZoneDrift;
  readonly meshes: readonly Mesh[];
  readonly materials: readonly MeshStandardMaterial[];
}

export interface Ground {
  readonly meshes: readonly Mesh[];
  readonly moving: readonly Mesh[];
  prepare(renderer: WebGLRenderer): Promise<void>;
  update(time: number): void;
  dispose(): void;
}

function driftAt(zone: ZoneDef, column: number, row: number): ZoneDrift | null {
  return zone.drifts.find((drift: ZoneDrift): boolean => column >= drift.column && column < drift.column + drift.columns && row >= drift.row && row < drift.row + drift.rows) ?? null;
}

function driftGround(content: Content, drift: ZoneDrift, batches: ReadonlyMap<string, ShapedBatch>, wet: number): DriftGround {
  const meshes: Mesh[] = [];
  const materials: MeshStandardMaterial[] = [];
  for (const [surfaceId, batch] of batches) {
    const mesh: Mesh | null = toMesh(content, surfaceId, 'ground', batch, wet);
    if (mesh === null || !(mesh.material instanceof MeshStandardMaterial)) continue;
    const own: MeshStandardMaterial = mesh.material.clone();
    wetGround(own, wet);
    patchZoneBounceMaterial(own);
    patchZoneLightMaterial(own);
    own.transparent = true;
    mesh.material = own;
    meshes.push(mesh);
    materials.push(own);
  }
  return { drift, meshes, materials };
}

function lattice(x: number, z: number): number {
  const value: number = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function smooth(t: number): number {
  const clamped: number = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

function noise(x: number, z: number): number {
  const baseX: number = Math.floor(x);
  const baseZ: number = Math.floor(z);
  const blendX: number = smooth(x - baseX);
  const blendZ: number = smooth(z - baseZ);
  const near: number = lattice(baseX, baseZ) * (1 - blendX) + lattice(baseX + 1, baseZ) * blendX;
  const far: number = lattice(baseX, baseZ + 1) * (1 - blendX) + lattice(baseX + 1, baseZ + 1) * blendX;
  return near * (1 - blendZ) + far * blendZ;
}

export interface FloorGrid {
  floor(column: number, row: number): boolean;
}

export function floorGrid(zone: ZoneDef): FloorGrid {
  const columns: number = Math.max(zoneColumns(zone), ...zone.tiles.map((line: string): number => line.length));
  const rows: number = zoneRows(zone);
  const cells: Uint8Array = new Uint8Array(columns * rows);
  for (let row: number = 0; row < rows; row += 1) {
    for (let column: number = 0; column < columns; column += 1) cells[row * columns + column] = isFloorCell(zone, column, row) ? 1 : 0;
  }
  return {
    floor(column: number, row: number): boolean {
      if (column < 0 || row < 0 || column >= columns || row >= rows) return false;
      return cells[row * columns + column] === 1;
    },
  };
}

interface Shading {
  readonly boundary: boolean;
  readonly zone: ZoneDef;
  readonly occluders: readonly Occluder[];
  readonly grid: FloorGrid;
}

function nearest(zone: ZoneDef, x: number, z: number, span: number, wanted: (column: number, row: number) => boolean): number {
  const column: number = Math.floor(x / zone.cellSize);
  const row: number = Math.floor(z / zone.cellSize);
  let best: number = Number.POSITIVE_INFINITY;
  for (let dr: number = -span; dr <= span; dr += 1) {
    for (let dc: number = -span; dc <= span; dc += 1) {
      if (!wanted(column + dc, row + dr)) continue;
      best = Math.min(best, distanceToCell(x, z, column + dc, row + dr, zone.cellSize));
    }
  }
  return best;
}

function shadeAt(shading: Shading, x: number, z: number): number {
  const { zone, occluders, grid } = shading;
  const macro: number = 1 - GROUND.macroDepth * noise(x * GROUND.macroScale, z * GROUND.macroScale);
  const detail: number = 1 - GROUND.detailDepth * noise(x * GROUND.detailScale + 31.7, z * GROUND.detailScale + 11.3);
  const occluded: number = occlusionAt(occluders, x, z);
  if (shading.boundary) {
    const edge: number = blendedOutside(grid, zone.cellSize, x, z);
    return macro * detail * occluded * (1 - 0.62 * edge);
  }
  if (zone.walls === null) return macro * detail * occluded;
  const toWall: number = nearest(zone, x, z, 1, (column: number, row: number): boolean => !grid.floor(column, row));
  const toFloor: number = nearest(zone, x, z, 1, (column: number, row: number): boolean => grid.floor(column, row));
  const edge: number = Math.max(toWall, toFloor);
  const wall: number = GROUND.wallShade + (1 - GROUND.wallShade) * smooth(edge / GROUND.wallReach);
  return macro * detail * wall * occluded;
}

function cornerIndex(batch: Batch, corner: Corner): number {
  if (corner.index !== null) return corner.index;
  corner.index = batch.positions.length / 3;
  batch.positions.push(corner.x, corner.y, corner.z);
  batch.normals.push(0, 1, 0);
  batch.uvs.push(corner.x, corner.z);
  batch.colors.push(corner.shade, corner.shade, corner.shade, corner.alpha);
  return corner.index;
}

function addFoundation(zone: ZoneDef, batch: Batch): void {
  const y: number = zone.floorHeight + GROUND.foundationLift;
  const left: number = -GROUND.foundationMargin;
  const right: number = zoneColumns(zone) * zone.cellSize + GROUND.foundationMargin;
  const back: number = zoneRows(zone) * zone.cellSize + GROUND.foundationMargin;
  const point = (x: number, z: number): number => cornerIndex(batch, { index: null, x, y, z, shade: GROUND.foundationShade, alpha: 1 });
  const a: number = point(left, left);
  const b: number = point(left, back);
  const c: number = point(right, back);
  const d: number = point(right, left);
  batch.indices.push(a, b, c, a, c, d);
}

export function coverLines(origin: number, cellSize: number, before: number, after: number): number[] {
  const step: number = cellSize / GROUND.divisions;
  const lines: number[] = [];
  for (let index: number = 0; index <= GROUND.divisions; index += 1) {
    const at: number = origin * cellSize + index * step;
    lines.push(index === 0 ? at - before : index === GROUND.divisions ? at + after : at);
  }
  return lines;
}

export function wornPoint(zone: ZoneDef, grid: FloorGrid, x: number, z: number): readonly [number, number] {
  const wear: number = 0.56 * smooth(nearest(zone, x, z, 1, (c: number, r: number): boolean => !grid.floor(c, r)) / 1.4);
  if (wear === 0) return [x, z];
  return [x + wear * (noise(z * 0.63, x * 0.17) - 0.5), z + wear * (noise(x * 0.63, z * 0.17 + 4) - 0.5)];
}

function coverPoints(zone: ZoneDef, column: number, row: number, grow: Grow): TilePoint[] {
  const xs: number[] = coverLines(column, zone.cellSize, grow.left, grow.right);
  return coverLines(row, zone.cellSize, grow.top, grow.bottom).flatMap((z: number): TilePoint[] => xs.map((x: number): TilePoint => ({ x, z })));
}

function coverCorners(shading: Shading, points: readonly TilePoint[], column: number, row: number, y: number, tone: number, alphaAt: ShareAt | null): Corner[] {
  const { zone } = shading;
  const bank: boolean = shading.boundary && !shading.grid.floor(column, row);
  return points.map(({ x, z }: TilePoint): Corner => {
    const drop: number = bank ? smooth(nearest(zone, x, z, 1, (c: number, r: number): boolean => shading.grid.floor(c, r)) / 1.8) * (0.34 + 0.45 * noise(x, z)) : 0;
    const [px, pz] = shading.boundary && !bank && zone.drifts.length === 0 ? wornPoint(zone, shading.grid, x, z) : [x, z];
    return { index: null, x: px, y: y + tileLift(zone, column, row, x, z) - drop, z: pz, shade: shadeAt(shading, px, pz) * tone, alpha: alphaAt === null ? 1 : alphaAt(x, z) };
  });
}

function cover(shading: Shading, batch: Batch, column: number, row: number, y: number, tone: number, alphaAt: ShareAt | null, grow: Grow = NO_GROW): void {
  const size: number = GROUND.divisions + 1;
  const grid: Corner[] = coverCorners(shading, coverPoints(shading.zone, column, row, grow), column, row, y, tone, alphaAt);
  const at = (i: number, j: number): Corner => {
    const found: Corner | undefined = grid[j * size + i];
    if (found === undefined) throw new Error('ground corner out of range');
    return found;
  };
  for (let j: number = 0; j < GROUND.divisions; j += 1) {
    for (let i: number = 0; i < GROUND.divisions; i += 1) {
      const corners: [Corner, Corner, Corner, Corner] = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)];
      if (corners.every((entry: Corner): boolean => entry.alpha <= 0)) continue;
      const a: number = cornerIndex(batch, corners[0]);
      const b: number = cornerIndex(batch, corners[1]);
      const c: number = cornerIndex(batch, corners[2]);
      const d: number = cornerIndex(batch, corners[3]);
      batch.indices.push(a, c, b, b, c, d);
    }
  }
}

function batchFor(batches: Map<string, Batch>, key: string): Batch {
  const found: Batch | undefined = batches.get(key);
  if (found !== undefined) return found;
  const made: Batch = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
  batches.set(key, made);
  return made;
}

function spillOf(content: Content, zone: ZoneDef, column: number, row: number): SurfaceDef | null {
  const surfaceId: string | undefined = zone.floors[tileAtCell(zone, column, row)];
  return surfaceId === undefined ? null : (content.surfaces.get(surfaceId) ?? null);
}

export interface SpillGrid {
  at(column: number, row: number): SurfaceDef | null;
}

export function spillGrid(content: Content, zone: ZoneDef): SpillGrid {
  const margin: number = GROUND_GRID.spillMargin;
  const columns: number = Math.max(zoneColumns(zone), ...zone.tiles.map((line: string): number => line.length)) + 2 * margin;
  const rows: number = zoneRows(zone) + 2 * margin;
  const cells: (SurfaceDef | null)[] = [];
  for (let row: number = 0; row < rows; row += 1) {
    for (let column: number = 0; column < columns; column += 1) cells.push(spillOf(content, zone, column - margin, row - margin));
  }
  return {
    at(column: number, row: number): SurfaceDef | null {
      const c: number = column + margin;
      const r: number = row + margin;
      if (c < 0 || r < 0 || c >= columns || r >= rows) return spillOf(content, zone, column, row);
      return cells[r * columns + c] ?? null;
    },
  };
}

function fringes(spills: SpillGrid, cell: FloorCell, own: SurfaceDef, soften: boolean): SurfaceDef[] {
  const found: Map<string, SurfaceDef> = new Map<string, SurfaceDef>();
  for (let dr: number = -1; dr <= 1; dr += 1) {
    for (let dc: number = -1; dc <= 1; dc += 1) {
      const other: SurfaceDef | null = spills.at(cell.column + dc, cell.row + dr);
      if (other !== null && (spreadsOnto(other, own) || (soften && other.spill === 0 && own.spill === 0 && other.id < own.id))) found.set(other.id, other);
    }
  }
  return [...found.values()];
}

type GroundBody = (geometry: BufferGeometry, look: Material) => Mesh;

function plainBody(geometry: BufferGeometry, look: Material): Mesh {
  return new Mesh(geometry, look);
}

function seenBody(batch: SeenBatch, body: typeof groundInView): GroundBody {
  const { cells } = batch;
  return cells === null ? plainBody : (geometry: BufferGeometry, look: Material): Mesh => body(geometry, cells, look);
}

function toMesh(content: Content, surfaceId: string, use: SurfaceUse, batch: ShapedBatch, wet: number, order: number = use === 'overlay' ? GROUND_ORDER.overlay : GROUND_ORDER.solid, body: GroundBody = plainBody, paved: boolean = false): Mesh | null {
  const def: SurfaceDef | undefined = content.surfaces.get(surfaceId);
  if (def === undefined || batch.indices.length === 0) return null;
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(batch.positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(batch.uvs, 2));
  geometry.setAttribute('color', new BufferAttribute(batch.colors, 4));
  geometry.setAttribute('normal', new BufferAttribute(batch.normals, 3));
  geometry.setIndex(batch.wideIndices ? new BufferAttribute(batch.indices, 1) : new Uint16BufferAttribute(batch.indices, 1));
  const mesh: Mesh = body(geometry, surfaceMaterial(def, use, wet, paved));
  mesh.receiveShadow = true;
  mesh.renderOrder = order;
  return mesh;
}

export interface GroundBatches {
  readonly solid: ReadonlyMap<string, SeenBatch>;
  readonly fringe: ReadonlyMap<string, SeenBatch>;
  readonly overlay: ReadonlyMap<string, SeenBatch>;
  readonly bed: ReadonlyMap<string, SeenBatch>;
  readonly drifting: ReadonlyMap<ZoneDrift, ReadonlyMap<string, ShapedBatch>>;
  readonly floor: ShapedFloor | null;
}

interface BuiltGround {
  readonly content: Content;
  readonly batches: GroundBatches;
}

const GROUND_PACE = { frameMs: 10 } as const;

const builtBatches: ZoneCache<BuiltGround> = zoneCache<BuiltGround>('ground', { keepsStanding: false });

export function groundBatches(content: Content, zone: ZoneDef): GroundBatches {
  return drained(groundBatchesWork(content, zone));
}

export async function prepareGround(content: Content, zone: ZoneDef, pacer: FramePacer = browserPacer()): Promise<void> {
  await stepPaced(discarded(groundBatchesWork(content, zone)), pacer, GROUND_PACE.frameMs, (): boolean => true);
}

function* discarded(work: Work<unknown>): Work {
  yield* work;
}

function* groundBatchesWork(content: Content, zone: ZoneDef): Work<GroundBatches> {
  const found: BuiltGround | undefined = builtBatches.get(zone);
  if (found !== undefined && found.content === content) return found.batches;
  const batches: GroundBatches = yield* shapeGroundWork(content, zone);
  builtBatches.set(zone, { content, batches });
  return batches;
}

function* shapeGroundWork(content: Content, zone: ZoneDef): Work<GroundBatches> {
  const { solid, fringe, overlay, bed, drifting, floor } = yield* rawGroundWork(content, zone);
  const shaped: ShapedFloor | null = floor === null || floor.indices.length === 0 ? null : yield* shapedFloorWork(floor);
  const drifts: Map<ZoneDrift, ReadonlyMap<string, ShapedBatch>> = new Map<ZoneDrift, ReadonlyMap<string, ShapedBatch>>();
  const batches: Omit<GroundBatches, 'drifting'> = {
    floor: shaped,
    solid: yield* seenBatchesWork(solid, 'solid'),
    fringe: yield* seenBatchesWork(fringe, 'fringe'),
    overlay: yield* seenBatchesWork(overlay, 'overlay'),
    bed: yield* seenBatchesWork(bed, 'bed'),
  };
  for (const [drift, own] of drifting) drifts.set(drift, yield* shapedBatchesWork(own));
  return { ...batches, drifting: drifts };
}

interface RawGround {
  readonly floor: FloorStack | null;
  readonly solid: ReadonlyMap<string, Batch>;
  readonly fringe: ReadonlyMap<string, Batch>;
  readonly overlay: ReadonlyMap<string, Batch>;
  readonly bed: ReadonlyMap<string, Batch>;
  readonly drifting: ReadonlyMap<ZoneDrift, ReadonlyMap<string, Batch>>;
}

function basin(zone: ZoneDef, batch: Batch): void {
  const margin: number = 12;
  const columns: number = zoneColumns(zone) + 2 * margin + 1;
  const rows: number = zoneRows(zone) + 2 * margin + 1;
  const start: number = batch.positions.length / 3;
  for (let row: number = 0; row < rows; row += 1) {
    for (let column: number = 0; column < columns; column += 1) {
      const x: number = (column - margin) * zone.cellSize;
      const z: number = (row - margin) * zone.cellSize;
      const value: number = noise(x * 0.18, z * 0.18);
      cornerIndex(batch, { index: null, x, z, y: zone.floorHeight - 0.99 + value * 0.14, shade: 0.045 + 0.1 * value, alpha: 1 });
      if (row === 0 || column === 0) continue;
      const end: number = start + row * columns + column;
      batch.indices.push(end - columns - 1, end - 1, end - columns, end - columns, end - 1, end);
    }
  }
}

function* rawGroundWork(content: Content, zone: ZoneDef): Work<RawGround> {
  const solid: Map<string, Batch> = new Map<string, Batch>();
  const fringe: Map<string, Batch> = new Map<string, Batch>();
  const overlay: Map<string, Batch> = new Map<string, Batch>();
  const bed: Map<string, Batch> = new Map<string, Batch>();
  const layers: Readonly<Record<GroundLayer, Map<string, Batch>>> = { solid, fringe, overlay, bed };
  const floorY: number = zone.floorHeight;
  const occluders: Occluder[] = zone.props.flatMap((placed: ZoneProp): Occluder[] => {
    const radius: number = content.props.get(placed.prop)?.blockRadius ?? 0;
    return radius > 0 && placed.when.length === 0 ? [{ x: placed.x, z: placed.z, radius }] : [];
  });
  const grid: FloorGrid = floorGrid(zone);
  const spills: SpillGrid = spillGrid(content, zone);
  const shading: Shading = { zone, occluders, grid, boundary: weatheredBank(zone) };

  const drifting: Map<ZoneDrift, Map<string, Batch>> = new Map<ZoneDrift, Map<string, Batch>>();
  if (zone.terrain !== null && zone.terrain.rough !== null) {
    let floor: FloorStack | null = null;
    const plainFloor = (ids: readonly string[]): boolean =>
      ids.every((id: string): boolean => {
        const def: SurfaceDef | undefined = content.surfaces.get(id);
        return def !== undefined && !metalSurface(def);
      });
    yield* terrainGroundWork(
      zone,
      {
        batchFor: (surface: string, layer: GroundLayer): Batch => batchFor(layers[layer], surface),
        floor: (solids: readonly string[], fringeIds: readonly string[], blendIds: readonly string[]): FloorStack | null => {
          floor = plainFloor([...solids, ...fringeIds, ...blendIds]) ? createFloorStack(solids, fringeIds, blendIds) : null;
          return floor;
        },
      },
      (surface: string): number => content.surfaces.get(surface)?.spill ?? 0,
    );
    return { solid, fringe, overlay, bed, drifting, floor };
  }
  const open: boolean = zone.walls === null && zone.terrain === null;
  const shareAt = (x: number, z: number): number => {
    const share: number = blendedOutside(grid, zone.cellSize, x, z);
    if (!open || zone.drifts.length > 0) return share;
    const gap: number = nearest(zone, x, z, 1, (c: number, r: number): boolean => !grid.floor(c, r));
    const lip: number = fringeShare(gap, zone.cellSize * GROUND.lipReach, noise(x, z) - 0.5);
    const wear: number = noise(x * 1.17, z * 1.17) - 0.5;
    return Math.max(lip, smooth(share + wear * share * (1 - share)));
  };
  const fallback: FloorCell[] = [];
  const stack: FloorStack | null = tileFloorStack(content, zone, GROUND.outsideShade);
  for (const cell of floorCells(zone)) {
    yield;
    const own: SurfaceDef | null = spills.at(cell.column, cell.row);
    if (own === null) continue;
    const drift: ZoneDrift | null = driftAt(zone, cell.column, cell.row);
    if (drift !== null) {
      const batches: Map<string, Batch> = drifting.get(drift) ?? new Map<string, Batch>();
      drifting.set(drift, batches);
      const grow: Grow = growAt(zone, cell.column, cell.row);
      cover(shading, batchFor(batches, own.id), cell.column, cell.row, floorY, 1, null, grow);
      const under: string = zone.outside?.surface ?? own.id;
      cover(shading, batchFor(solid, under), cell.column, cell.row, floorY - GROUND.driftBedDepth, GROUND.driftBedShade, null, grow);
      continue;
    }
    const fringeShares: Map<string, ShareAt> = new Map<string, ShareAt>();
    for (const other of fringes(spills, cell, own, open && zone.drifts.length === 0)) {
      fringeShares.set(other.id, (x: number, z: number): number => {
        const distance: number = nearest(zone, x, z, 1, (column: number, row: number): boolean => spills.at(column, row)?.id === other.id);
        const ragged: number = (noise(x * GROUND.fringeNoiseScale + 7.3, z * GROUND.fringeNoiseScale + 3.1) - 0.5) * GROUND.fringeNoise;
        const reach: number = other.spill === 0 ? zone.cellSize * GROUND.pavingReach : GROUND.fringeReach;
        return fringeShare(distance, reach, ragged);
      });
    }
    const grow: Grow = growAt(zone, cell.column, cell.row);
    if (stack !== null) {
      const points: TilePoint[] = coverPoints(zone, cell.column, cell.row, grow);
      const corners: Corner[] = coverCorners(shading, points, cell.column, cell.row, floorY, 1, null);
      if (coverTile(stack, { solid: own.id, points, corners, fringes: fringeShares, outside: nearOpenGround(grid, cell.column, cell.row) ? shareAt : null })) continue;
    }
    if (open && stack !== null) fallback.push(cell);
    cover(shading, batchFor(solid, own.id), cell.column, cell.row, floorY, 1, null, grow);
    for (const [id, alphaAt] of fringeShares) cover(shading, batchFor(fringe, id), cell.column, cell.row, floorY + GROUND.overlayLift, 1, alphaAt);
  }

  const outside = zone.outside;
  if (outside !== null) {
    if (shading.boundary) basin(zone, batchFor(solid, outside.surface));
    else if (shoreKit(zone) !== undefined) addFoundation(zone, batchFor(solid, outside.surface));
    if (STONE_ONLY && shoreKit(zone) !== undefined) buildRim(zone, batchFor(solid, outside.surface));
    const reach: number = outside.reach * zone.cellSize;
    const span: number = Math.ceil(outside.reach);
    const alphaAt = (x: number, z: number): number => {
      if (open) {
        const fade: number = shelfFade(grid, zone.cellSize, x, z, reach);
        if (zone.drifts.length > 0) return shareAt(x, z) * fade;
        const gap: number = nearest(zone, x, z, 1, (c: number, r: number): boolean => grid.floor(c, r));
        return Math.max(fade, fringeShare(gap, Math.min(reach, zone.cellSize), 0));
      }
      const distance: number = nearest(zone, x, z, span, (column: number, row: number): boolean => grid.floor(column, row));
      return smooth(1 - distance / reach);
    };
    const shelf: Batch = batchFor(open ? bed : overlay, outside.surface);
    const cells: OutsideCell[] = outsideCells(zone, outside.reach);
    for (const cell of cells) {
      yield;
      cover(shading, shelf, cell.column, cell.row, floorY + GROUND.outsideLift, GROUND.outsideShade, alphaAt);
    }
    for (const cell of open && stack === null ? floorCells(zone) : fallback) {
      if (driftAt(zone, cell.column, cell.row) === null && nearOpenGround(grid, cell.column, cell.row)) cover(shading, batchFor(overlay, outside.surface), cell.column, cell.row, floorY + GROUND.overlayLift, GROUND.outsideShade, shareAt, growAt(zone, cell.column, cell.row));
    }
  }
  if (zone.terrain !== null) buildCliffs(zone, batchFor(solid, zone.terrain.cliff));
  return { solid, fringe, overlay, bed, drifting, floor: stack };
}

export function solidOrder(layered: boolean, zone: ZoneDef, surface: string, cells: GroundCells | null): number {
  if (!layered) return GROUND_ORDER.floor;
  if (zone.terrain !== null || zone.outside?.surface !== surface) return GROUND_ORDER.solid;
  return entirelyBelow(cells, zone.floorHeight + GROUND.foundationLift) ? GROUND_ORDER.basin : GROUND_ORDER.solid;
}

export function fringeOffset(zone: ZoneDef): number {
  return zone.walls === null && zone.terrain === null && zone.drifts.length === 0 ? -GROUND.overlayLift : 0;
}

export function buildGround(content: Content, zone: ZoneDef): Ground {
  const { solid, fringe, overlay, bed, drifting, floor } = groundBatches(content, zone);
  const layered: LayeredFloor | null = floor === null ? null : layeredFloor(content, zone, floor);
  const paved: boolean = layered === null && CAUSEWAYS.has(zone.id);
  const zoneWet: number = zone.weather.wet;

  const meshes: Mesh[] = [];
  for (const [surfaceId, batch] of solid) {
    const order: number = solidOrder(layered !== null, zone, surfaceId, batch.cells);
    const mesh: Mesh | null = toMesh(content, surfaceId, 'ground', batch, zoneWet, order, seenBody(batch, groundInView), paved);
    if (mesh !== null) meshes.push(mesh);
  }
  const edges: string[] = [...fringe.keys()].toSorted((a: string, b: string): number => compareFringes(content, a, b));
  for (const [index, surfaceId] of edges.entries()) {
    const batch: SeenBatch | undefined = fringe.get(surfaceId);
    if (batch === undefined) continue;
    const order: number = GROUND_ORDER.fringe + (GROUND_ORDER.overlay - GROUND_ORDER.fringe) * (index / edges.length);
    const mesh: Mesh | null = toMesh(content, surfaceId, 'overlay', batch, zoneWet, order, seenBody(batch, groundWhenSeen), paved);
    if (mesh === null) continue;
    mesh.position.y = fringeOffset(zone);
    meshes.push(mesh);
  }
  for (const [surfaceId, batch] of overlay) {
    const mesh: Mesh | null = toMesh(content, surfaceId, 'overlay', batch, zoneWet, GROUND_ORDER.overlay, seenBody(batch, groundWhenSeen), paved);
    if (mesh !== null) meshes.push(mesh);
  }
  const shelfUse: SurfaceUse = zone.terrain !== null && zone.terrain.rough !== null ? 'feather' : weatheredBank(zone) ? 'overlay' : 'bed';
  for (const [surfaceId, batch] of bed) {
    const mesh: Mesh | null = toMesh(content, surfaceId, shelfUse, batch, zoneWet, GROUND_ORDER.overlay, seenBody(batch, groundWhenSeen));
    if (mesh !== null) meshes.push(mesh);
  }
  const drifts: DriftGround[] = [...drifting].map(([drift, batches]: [ZoneDrift, ReadonlyMap<string, ShapedBatch>]): DriftGround => driftGround(content, drift, batches, zoneWet));
  if (layered !== null) {
    layered.mesh.renderOrder = GROUND_ORDER.floor;
    meshes.push(layered.mesh);
  }
  const moving: readonly Mesh[] = drifts.flatMap((entry: DriftGround): readonly Mesh[] => entry.meshes);
  return {
    meshes: [...meshes, ...moving],
    moving,
    async prepare(renderer: WebGLRenderer): Promise<void> {
      await layered?.prepare(renderer);
    },
    update(time: number): void {
      for (const entry of drifts) {
        const shown: number = driftShown(entry.drift, time);
        for (const material of entry.materials) material.opacity = shown;
        for (const mesh of entry.meshes) {
          mesh.visible = shown > 0;
          mesh.position.y = -GROUND.driftSink * (1 - shown);
        }
      }
    },
    dispose(): void {
      layered?.dispose();
      for (const mesh of meshes) mesh.geometry.dispose();
      for (const entry of drifts) {
        for (const mesh of entry.meshes) mesh.geometry.dispose();
        for (const material of entry.materials) material.dispose();
      }
    },
  };
}

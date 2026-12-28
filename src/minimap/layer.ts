import type { GridStamp, NavGrid } from '../../sim/nav/grid.ts';
import type { ExploreGrid } from '../../sim/world/exploration.ts';
import { floorOf } from '../../sim/world/descent-path.ts';
import { exploreGrid } from '../../sim/world/exploration.ts';
import type { World } from '../../sim/world/types.ts';
import { outlineOf, patchesIn } from './outline.ts';
import type { OutlineGrid, OutlineLines } from './outline.ts';
import { boxInView } from './projection.ts';
import type { MapMatrix } from './projection.ts';
import type { WorldBox } from './zone-fit.ts';

type Rgba = readonly [number, number, number, number];

export interface LayerLook {
  readonly floor: Rgba;
  readonly wall: Rgba;
  readonly rubble: Rgba;
  readonly wallCells: number;
}

export const LAYER = {
  floor: [128, 140, 158, 92],
  wall: [6, 9, 14, 170],
  rubble: [92, 98, 108, 70],
  wallCells: 3,
  channels: 4,
  softCells: 2,
  softReach: 2.5,
  edgeShare: 0.5,
  middle: 0.5,
} as const;

export interface LayerRect {
  readonly column: number;
  readonly row: number;
  readonly columns: number;
  readonly rows: number;
}

export interface LayerPixels extends OutlineGrid {
  readonly data: Uint8ClampedArray<ArrayBuffer>;
  update(world: World): LayerRect | null;
}

export interface MapLayer {
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
  refresh(world: World): boolean;
  trace(context: CanvasRenderingContext2D, matrix: MapMatrix, width: number, height: number, pen: number): void;
}

interface OutlinePatch {
  readonly box: WorldBox;
  readonly clear: Path2D;
  readonly faint: Path2D;
}

interface InkPass {
  readonly colour: string;
  readonly width: number;
}

export const INK = {
  join: 'round',
  faint: 0.45,
  passes: [
    { colour: 'rgba(4, 6, 10, 0.7)', width: 2.5 },
    { colour: '#ecdfc0', width: 1 },
  ],
} as const;

export function mapDiscovery(world: World): Uint8Array | undefined {
  const floor = floorOf(world.zone);
  return floor === undefined ? world.player.explored[world.zone.id] : floor.fog.get(world.player);
}

function solidAt(grid: NavGrid, column: number, row: number): boolean {
  if (column < 0 || row < 0 || column >= grid.columns || row >= grid.rows) return true;
  return grid.solid[row * grid.columns + column] === 1;
}

function edgeOf(grid: NavGrid, column: number, row: number, reach: number): boolean {
  for (let step: number = 1; step <= reach; step += 1) {
    if (!solidAt(grid, column - step, row) || !solidAt(grid, column + step, row) || !solidAt(grid, column, row - step) || !solidAt(grid, column, row + step)) return true;
  }
  return false;
}

function paint(grid: NavGrid, column: number, row: number, look: LayerLook): Rgba | null {
  const index: number = row * grid.columns + column;
  if (grid.solid[index] === 1) return edgeOf(grid, column, row, look.wallCells) ? look.wall : null;
  return grid.walkable[index] === 1 ? look.floor : look.rubble;
}

function seenAround(seen: Uint8Array, explore: ExploreGrid, x: number, z: number): number {
  const column: number = Math.floor(x);
  const row: number = Math.floor(z);
  if (seen[row * explore.columns + column] !== 1) return 0;
  let lit: number = 0;
  let total: number = 0;
  for (let down: number = Math.max(0, row - LAYER.softCells); down <= Math.min(explore.rows - 1, row + LAYER.softCells); down += 1) {
    const rowWeight: number = LAYER.softReach - Math.abs(down + LAYER.middle - z);
    if (rowWeight <= 0) continue;
    for (let across: number = Math.max(0, column - LAYER.softCells); across <= Math.min(explore.columns - 1, column + LAYER.softCells); across += 1) {
      const weight: number = rowWeight * Math.max(0, LAYER.softReach - Math.abs(across + LAYER.middle - x));
      total += weight;
      if (seen[down * explore.columns + across] === 1) lit += weight;
    }
  }
  if (lit >= total) return 1;
  const share: number = Math.max(0, (lit / total - LAYER.edgeShare) / (1 - LAYER.edgeShare));
  return share * share * (3 - 2 * share);
}

function changedCells(before: Uint8Array | null, after: Uint8Array, explore: ExploreGrid): LayerRect | null {
  let left: number = explore.columns;
  let top: number = explore.rows;
  let right: number = -1;
  let bottom: number = -1;
  for (let row: number = 0; row < explore.rows; row += 1) {
    const start: number = row * explore.columns;
    for (let column: number = 0; column < explore.columns; column += 1) {
      if ((before === null ? 0 : before[start + column]) === after[start + column]) continue;
      left = Math.min(left, column);
      right = Math.max(right, column);
      top = Math.min(top, row);
      bottom = Math.max(bottom, row);
    }
  }
  if (right < 0) return null;
  return { column: left, row: top, columns: right - left + 1, rows: bottom - top + 1 };
}

function navRect(cells: LayerRect, nav: NavGrid, explore: ExploreGrid): LayerRect {
  const ratio: number = nav.cellSize / explore.cellSize;
  const left: number = Math.max(0, Math.floor((cells.column - LAYER.softCells) / ratio));
  const top: number = Math.max(0, Math.floor((cells.row - LAYER.softCells) / ratio));
  const right: number = Math.min(nav.columns, Math.ceil((cells.column + cells.columns + LAYER.softCells) / ratio));
  const bottom: number = Math.min(nav.rows, Math.ceil((cells.row + cells.rows + LAYER.softCells) / ratio));
  return { column: left, row: top, columns: Math.max(0, right - left), rows: Math.max(0, bottom - top) };
}

function pixelBuffer(columns: number, rows: number): LayerPixels['data'] {
  return new Uint8ClampedArray(columns * rows * LAYER.channels);
}

export function createLayerPixels(look: LayerLook = LAYER, allocate: typeof pixelBuffer = pixelBuffer): LayerPixels {
  let discovery: Uint8Array | undefined;
  let grid: NavGrid | null = null;
  let revision: number = -1;
  let stamp: GridStamp | null = null;
  let drawnSeen: Uint8Array = new Uint8Array(0);
  let data: Uint8ClampedArray<ArrayBuffer> = new Uint8ClampedArray(0);
  let lightField: Float32Array = new Float32Array(0);
  let columns: number = 0;
  let rows: number = 0;

  const fill = (nav: NavGrid, explore: ExploreGrid, seen: Uint8Array, rect: LayerRect): void => {
    const ratio: number = nav.cellSize / explore.cellSize;
    for (let row: number = rect.row; row < rect.row + rect.rows; row += 1) {
      const z: number = (row + LAYER.middle) * ratio;
      for (let column: number = rect.column; column < rect.column + rect.columns; column += 1) {
        const index: number = row * nav.columns + column;
        const at: number = index * LAYER.channels;
        const light: number = seenAround(seen, explore, (column + LAYER.middle) * ratio, z);
        lightField[index] = light;
        const colour: Rgba | null = light <= 0 ? null : paint(nav, column, row, look);
        if (colour === null) {
          data.fill(0, at, at + LAYER.channels);
          continue;
        }
        data[at] = colour[0];
        data[at + 1] = colour[1];
        data[at + 2] = colour[2];
        data[at + 3] = Math.round(colour[3] * light);
      }
    }
  };

  return {
    get columns(): number {
      return columns;
    },
    get rows(): number {
      return rows;
    },
    get data(): Uint8ClampedArray<ArrayBuffer> {
      return data;
    },
    get cellSize(): number {
      return grid?.cellSize ?? 0;
    },
    solid(column: number, row: number): boolean {
      return grid === null || solidAt(grid, column, row);
    },
    light(column: number, row: number): number {
      if (column < 0 || row < 0 || column >= columns || row >= rows) return 0;
      return lightField[row * columns + column] ?? 0;
    },
    update(world: World): LayerRect | null {
      const stampChanged: boolean = stamp !== world.shoreBlocks;
      const active = mapDiscovery(world);
      if (grid === world.grid && discovery === active && revision === world.player.exploredRevision && !stampChanged) return null;
      const nav: NavGrid = world.grid;
      const explore: ExploreGrid = exploreGrid(world.zone);
      discovery = active;
      const seen: Uint8Array = active ?? new Uint8Array(explore.columns * explore.rows);
      revision = world.player.exploredRevision;
      stamp = world.shoreBlocks;
      const resized: boolean = grid !== nav || drawnSeen.length !== seen.length;
      if (resized) {
        grid = nav;
        columns = nav.columns;
        rows = nav.rows;
        data = allocate(columns, rows);
        lightField = new Float32Array(columns * rows);
      }
      if (!resized && stampChanged) {
        drawnSeen = seen.slice();
        const whole: LayerRect = { column: 0, row: 0, columns, rows };
        fill(nav, explore, seen, whole);
        return whole;
      }
      const cells: LayerRect | null = changedCells(resized ? null : drawnSeen, seen, explore);
      if (resized) drawnSeen = seen.slice();
      else if (cells !== null) drawnSeen.set(seen);
      if (cells === null) return resized ? { column: 0, row: 0, columns: 0, rows: 0 } : null;
      const rect: LayerRect = navRect(cells, nav, explore);
      fill(nav, explore, seen, rect);
      return rect;
    },
  };
}

function pathOf(lines: readonly number[]): Path2D {
  const path: Path2D = new Path2D();
  for (let at: number = 0; at + 3 < lines.length; at += 4) {
    path.moveTo(lines[at] ?? 0, lines[at + 1] ?? 0);
    path.lineTo(lines[at + 2] ?? 0, lines[at + 3] ?? 0);
  }
  return path;
}

interface LayerContext extends Pick<CanvasRenderingContext2D, 'putImageData'> {
  isContextLost?(): boolean;
}

interface LayerCanvas extends EventTarget {
  getContext(type: '2d'): LayerContext | null;
}

type LayerUpload = (image: ImageData, rect: LayerRect | null) => boolean;

interface PageRestores {
  count: number;
}

const restores: WeakMap<EventTarget, PageRestores> = new WeakMap<EventTarget, PageRestores>();

function pageRestores(page: EventTarget): PageRestores {
  const known: PageRestores | undefined = restores.get(page);
  if (known !== undefined) return known;
  const events: PageRestores = { count: 0 };
  const invalidate = (): void => {
    events.count += 1;
  };
  page.addEventListener('visibilitychange', invalidate, true);
  page.addEventListener('pageshow', invalidate);
  page.addEventListener('webglcontextrestored', invalidate, true);
  restores.set(page, events);
  return events;
}

export function createLayerUpload(canvas: LayerCanvas, page: EventTarget): LayerUpload {
  const events: PageRestores = pageRestores(page);
  let last: number = events.count;
  let stale: boolean = false;
  canvas.addEventListener('contextrestored', (): void => {
    stale = true;
  });
  return (image: ImageData, rect: LayerRect | null): boolean => {
    if (last !== events.count) stale = true;
    if (!stale && (rect === null || rect.columns === 0 || rect.rows === 0)) return false;
    const context: LayerContext | null = canvas.getContext('2d');
    if (context === null || context.isContextLost?.() === true) {
      stale = true;
      return false;
    }
    if (stale || rect === null) context.putImageData(image, 0, 0);
    else context.putImageData(image, 0, 0, rect.column, rect.row, rect.columns, rect.rows);
    last = events.count;
    stale = false;
    return true;
  };
}

export function createMapLayer(look: LayerLook = LAYER): MapLayer {
  const patches: Map<number, OutlinePatch> = new Map<number, OutlinePatch>();
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  const upload: LayerUpload = createLayerUpload(canvas, window);
  let image: ImageData | null = null;
  const pixels: LayerPixels = createLayerPixels(look, (columns: number, rows: number): LayerPixels['data'] => {
    patches.clear();
    canvas.width = columns;
    canvas.height = rows;
    image = new ImageData(columns, rows);
    return image.data;
  });
  let width: number = 0;
  let height: number = 0;

  return {
    canvas,
    get width(): number {
      return width;
    },
    get height(): number {
      return height;
    },
    refresh(world: World): boolean {
      const rect: LayerRect | null = pixels.update(world);
      const uploaded: boolean = image !== null && upload(image, rect);
      if (rect === null) return uploaded;
      width = world.grid.columns * world.grid.cellSize;
      height = world.grid.rows * world.grid.cellSize;
      if (rect.columns === 0 || rect.rows === 0) return true;
      for (const patch of patchesIn(rect, pixels.columns, pixels.rows)) {
        const id: number = patch.row * pixels.columns + patch.column;
        const lines: OutlineLines = outlineOf(pixels, patch);
        if (lines.clear.length + lines.faint.length === 0) {
          patches.delete(id);
          continue;
        }
        const size: number = pixels.cellSize;
        const box: WorldBox = { minX: patch.column * size, minZ: patch.row * size, maxX: (patch.column + patch.columns + 1) * size, maxZ: (patch.row + patch.rows + 1) * size };
        patches.set(id, { box, clear: pathOf(lines.clear), faint: pathOf(lines.faint) });
      }
      return true;
    },
    trace(context: CanvasRenderingContext2D, matrix: MapMatrix, across: number, down: number, pen: number): void {
      const shown: readonly OutlinePatch[] = [...patches.values()].filter((patch: OutlinePatch): boolean => boxInView(matrix, patch.box, across, down));
      const metre: number = Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c));
      const passes: readonly InkPass[] = INK.passes;
      context.save();
      context.lineCap = INK.join;
      context.lineJoin = INK.join;
      for (const pass of passes) {
        context.strokeStyle = pass.colour;
        context.lineWidth = (pen * pass.width) / metre;
        context.globalAlpha = 1;
        for (const patch of shown) context.stroke(patch.clear);
        context.globalAlpha = INK.faint;
        for (const patch of shown) context.stroke(patch.faint);
      }
      context.restore();
    },
  };
}

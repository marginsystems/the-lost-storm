import type { MapLayer } from './layer.ts';
import type { MapMatrix } from './projection.ts';

export const CORNER_TERRAIN = { margin: 16, guard: 2, maxRatio: 3 } as const;

interface TerrainSize {
  readonly width: number;
  readonly height: number;
  readonly ratio: number;
}

interface Anchor extends TerrainSize {
  readonly matrix: MapMatrix;
}

function lost(context: { isContextLost?(): boolean }): boolean {
  return context.isContextLost?.() === true;
}

export interface CornerTerrain {
  invalidate(): void;
  paint(context: CanvasRenderingContext2D, matrix: MapMatrix, size: TerrainSize, pen: number): boolean;
}

export function terrainAnchor(matrix: MapMatrix, ratio: number): MapMatrix {
  return { ...matrix, e: Math.round(matrix.e * ratio) / ratio, f: Math.round(matrix.f * ratio) / ratio };
}

export function terrainFits(anchor: Anchor, matrix: MapMatrix, size: TerrainSize): boolean {
  const old: MapMatrix = anchor.matrix;
  const room: number = CORNER_TERRAIN.margin - CORNER_TERRAIN.guard;
  return anchor.width === size.width && anchor.height === size.height && anchor.ratio === size.ratio
    && old.a === matrix.a && old.b === matrix.b && old.c === matrix.c && old.d === matrix.d
    && Math.abs(matrix.e - old.e) <= room && Math.abs(matrix.f - old.f) <= room;
}

export function paintTerrain(context: CanvasRenderingContext2D, layer: MapLayer, matrix: MapMatrix, width: number, height: number, pen: number, ratio: number): void {
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(layer.canvas, 0, 0, layer.width, layer.height);
  layer.trace(context, matrix, width, height, pen);
}

export function createCornerTerrain(layer: MapLayer): CornerTerrain {
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  const terrain: CanvasRenderingContext2D | null = canvas.getContext('2d');
  const margin: number = CORNER_TERRAIN.margin;
  let anchor: Anchor | null = null;
  const invalidate = (): void => { anchor = null; };
  canvas.addEventListener('contextrestored', invalidate);
  layer.canvas.addEventListener('contextrestored', invalidate);
  window.addEventListener('visibilitychange', invalidate, true);
  window.addEventListener('pageshow', invalidate);
  window.addEventListener('webglcontextrestored', invalidate, true);
  return {
    invalidate,
    paint(context: CanvasRenderingContext2D, matrix: MapMatrix, size: TerrainSize, pen: number): boolean {
      if (terrain === null || lost(terrain) || size.width <= 0 || size.height <= 0) {
        invalidate();
        return false;
      }
      const ratio: number = Math.max(size.ratio, Math.min(CORNER_TERRAIN.maxRatio, window.devicePixelRatio));
      const { width, height } = size;
      if (anchor === null || !terrainFits(anchor, matrix, { width, height, ratio })) {
        const across: number = width + 2 * margin;
        const down: number = height + 2 * margin;
        const cols: number = Math.ceil(across * ratio);
        const rows: number = Math.ceil(down * ratio);
        if (canvas.width !== cols) canvas.width = cols;
        if (canvas.height !== rows) canvas.height = rows;
        const snapped: MapMatrix = terrainAnchor(matrix, ratio);
        const centred: MapMatrix = { ...snapped, e: snapped.e + margin, f: snapped.f + margin };
        paintTerrain(terrain, layer, centred, across, down, pen, ratio);
        anchor = { matrix: snapped, width, height, ratio };
      }
      const left: number = (margin + anchor.matrix.e - matrix.e) * ratio;
      const top: number = (margin + anchor.matrix.f - matrix.f) * ratio;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.globalCompositeOperation = 'copy';
      try {
        context.drawImage(canvas, left, top, width * ratio, height * ratio, 0, 0, width * size.ratio, height * size.ratio);
      } finally {
        context.globalCompositeOperation = 'source-over';
      }
      return true;
    },
  };
}

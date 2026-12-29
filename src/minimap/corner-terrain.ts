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

interface Drawing extends Anchor {
  readonly pen: number;
}

interface Destination extends Pick<CanvasRenderingContext2D, 'setTransform' | 'drawImage' | 'imageSmoothingEnabled' | 'imageSmoothingQuality' | 'globalCompositeOperation'> {
  readonly canvas: Pick<HTMLCanvasElement, 'width' | 'height'>;
}

function lost(context: { isContextLost?(): boolean }): boolean {
  return context.isContextLost?.() === true;
}

export interface CornerTerrain {
  invalidate(): void;
  paint(context: Destination, matrix: MapMatrix, size: TerrainSize, pen: number): boolean;
}

export function terrainAnchor(matrix: MapMatrix, ratio: number): MapMatrix {
  return { ...matrix, e: Math.round(matrix.e * ratio) / ratio, f: Math.round(matrix.f * ratio) / ratio };
}

function sameScale(anchor: Anchor, matrix: MapMatrix, size: TerrainSize): boolean {
  const old: MapMatrix = anchor.matrix;
  return anchor.width === size.width && anchor.height === size.height && anchor.ratio === size.ratio
    && old.a === matrix.a && old.b === matrix.b && old.c === matrix.c && old.d === matrix.d;
}

export function terrainFits(anchor: Anchor, matrix: MapMatrix, size: TerrainSize): boolean {
  const room: number = CORNER_TERRAIN.margin - CORNER_TERRAIN.guard;
  return sameScale(anchor, matrix, size) && Math.abs(matrix.e - anchor.matrix.e) <= room && Math.abs(matrix.f - anchor.matrix.f) <= room;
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

export function createCornerTerrain(layer: MapLayer, touch: boolean): CornerTerrain {
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  const terrain: CanvasRenderingContext2D | null = canvas.getContext('2d');
  const margin: number = CORNER_TERRAIN.margin;
  let anchor: Drawing | null = null;
  let captured: boolean = false;
  const invalidate = (): void => { anchor = null; };
  canvas.addEventListener('contextrestored', invalidate);
  layer.canvas.addEventListener('contextrestored', invalidate);
  window.addEventListener('visibilitychange', invalidate, true);
  window.addEventListener('pageshow', invalidate);
  window.addEventListener('webglcontextrestored', invalidate, true);
  return {
    invalidate,
    paint(context: Destination, matrix: MapMatrix, size: TerrainSize, pen: number): boolean {
      if (terrain === null || lost(terrain) || size.width <= 0 || size.height <= 0) {
        invalidate();
        return false;
      }
      const { width, height } = size;
      const ratio: number = touch ? Math.max(size.ratio, Math.min(CORNER_TERRAIN.maxRatio, window.devicePixelRatio)) : size.ratio;
      if (!touch) {
        if (anchor === null || anchor.pen !== pen || !sameScale(anchor, matrix, size) || anchor.matrix.e !== matrix.e || anchor.matrix.f !== matrix.f) {
          anchor = { matrix, width, height, ratio, pen };
          captured = false;
          return false;
        }
        if (!captured || canvas.width !== context.canvas.width || canvas.height !== context.canvas.height) {
          if (canvas.width !== context.canvas.width) canvas.width = context.canvas.width;
          if (canvas.height !== context.canvas.height) canvas.height = context.canvas.height;
          paintTerrain(terrain, layer, matrix, width, height, pen, ratio);
          captured = true;
        }
      } else if (anchor === null || anchor.pen !== pen || !terrainFits(anchor, matrix, { width, height, ratio })) {
        const across: number = width + 2 * margin;
        const down: number = height + 2 * margin;
        const cols: number = Math.ceil(across * ratio);
        const rows: number = Math.ceil(down * ratio);
        if (canvas.width !== cols) canvas.width = cols;
        if (canvas.height !== rows) canvas.height = rows;
        const snapped: MapMatrix = terrainAnchor(matrix, ratio);
        const centred: MapMatrix = { ...snapped, e: snapped.e + margin, f: snapped.f + margin };
        paintTerrain(terrain, layer, centred, across, down, pen, ratio);
        anchor = { matrix: snapped, width, height, ratio, pen };
      }
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.globalCompositeOperation = 'copy';
      try {
        if (touch) {
          const left: number = (margin + anchor.matrix.e - matrix.e) * ratio;
          const top: number = (margin + anchor.matrix.f - matrix.f) * ratio;
          context.drawImage(canvas, left, top, width * ratio, height * ratio, 0, 0, width * size.ratio, height * size.ratio);
        } else context.drawImage(canvas, 0, 0);
      } finally {
        context.globalCompositeOperation = 'source-over';
      }
      return true;
    },
  };
}

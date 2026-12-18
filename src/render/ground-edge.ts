export const GROUND_EDGE_BLEND = {
  halfCells: 1.2,
  coverLow: 0.45,
  coverHigh: 0.95,
  shelfLow: 0.03,
  shelfHigh: 0.3,
} as const;

export interface FloorMask {
  floor(column: number, row: number): boolean;
}

function overlap(fromA: number, toA: number, fromB: number, toB: number): number {
  return Math.max(0, Math.min(toA, toB) - Math.max(fromA, fromB));
}

export function floorCover(mask: FloorMask, cellSize: number, x: number, z: number, half: number): number {
  const left: number = x - half;
  const right: number = x + half;
  const top: number = z - half;
  const bottom: number = z + half;
  const firstColumn: number = Math.floor(left / cellSize);
  const lastColumn: number = Math.floor(right / cellSize);
  const firstRow: number = Math.floor(top / cellSize);
  const lastRow: number = Math.floor(bottom / cellSize);
  let covered: number = 0;
  for (let row: number = firstRow; row <= lastRow; row += 1) {
    const height: number = overlap(top, bottom, row * cellSize, (row + 1) * cellSize);
    if (height <= 0) continue;
    for (let column: number = firstColumn; column <= lastColumn; column += 1) {
      if (!mask.floor(column, row)) continue;
      covered += height * overlap(left, right, column * cellSize, (column + 1) * cellSize);
    }
  }
  const area: number = (2 * half) * (2 * half);
  return area <= 0 ? 0 : Math.min(1, covered / area);
}

function smoothstep(from: number, to: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function outsideShare(cover: number): number {
  return 1 - smoothstep(GROUND_EDGE_BLEND.coverLow, GROUND_EDGE_BLEND.coverHigh, cover);
}

export function edgeBlur(cellSize: number): number {
  return GROUND_EDGE_BLEND.halfCells * cellSize;
}

export function blendedOutside(mask: FloorMask, cellSize: number, x: number, z: number): number {
  return outsideShare(floorCover(mask, cellSize, x, z, edgeBlur(cellSize)));
}

export function shelfFade(mask: FloorMask, cellSize: number, x: number, z: number, reach: number): number {
  return smoothstep(GROUND_EDGE_BLEND.shelfLow, GROUND_EDGE_BLEND.shelfHigh, floorCover(mask, cellSize, x, z, reach));
}

export function nearOpenGround(mask: FloorMask, column: number, row: number): boolean {
  const span: number = Math.ceil(GROUND_EDGE_BLEND.halfCells);
  for (let dr: number = -span; dr <= span; dr += 1) {
    for (let dc: number = -span; dc <= span; dc += 1) {
      if (!mask.floor(column + dc, row + dr)) return true;
    }
  }
  return false;
}

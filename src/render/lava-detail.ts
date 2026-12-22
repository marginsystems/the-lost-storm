import { lavaHash, tiledNoise } from './lava-field.ts';

export const LAVA_DETAIL = {
  size: 256,
  warpCells: 4,
  warp: 0.1,
  foldCells: 5,
  creaseCells: 11,
  grainCells: 27,
  foldShare: 0.56,
  creaseShare: 0.3,
  plateCells: 6,
  plateJitter: 0.48,
  plateReach: 0.7,
  slopeMost: 9,
} as const;

const DETAIL_LANES = 4;
const BYTE = 255;
const SALT = { warpX: 61, warpZ: 67, fold: 71, crease: 73, grain: 79, plateX: 83, plateZ: 89 } as const;

export interface LavaDetail {
  readonly size: number;
  readonly pixels: Uint8Array<ArrayBuffer>;
}

function wrapped(value: number, span: number): number {
  return ((value % span) + span) % span;
}

function foldHeight(u: number, v: number): number {
  const d = LAVA_DETAIL;
  const fold: number = Math.abs(tiledNoise(u, v, d.foldCells, SALT.fold) * 2 - 1);
  const crease: number = Math.abs(tiledNoise(u, v, d.creaseCells, SALT.crease) * 2 - 1);
  const grain: number = tiledNoise(u, v, d.grainCells, SALT.grain);
  return Math.sqrt(fold) * d.foldShare + Math.sqrt(crease) * d.creaseShare + grain * (1 - d.foldShare - d.creaseShare);
}

function plateGap(u: number, v: number): number {
  const d = LAVA_DETAIL;
  const x: number = u * d.plateCells;
  const z: number = v * d.plateCells;
  const left: number = Math.floor(x);
  const top: number = Math.floor(z);
  let nearest: number = Number.POSITIVE_INFINITY;
  let second: number = Number.POSITIVE_INFINITY;
  for (let row: number = top - 1; row <= top + 1; row += 1) {
    for (let column: number = left - 1; column <= left + 1; column += 1) {
      const c: number = wrapped(column, d.plateCells);
      const r: number = wrapped(row, d.plateCells);
      const px: number = column + 0.5 + (lavaHash(c, r, SALT.plateX) * 2 - 1) * d.plateJitter;
      const pz: number = row + 0.5 + (lavaHash(c, r, SALT.plateZ) * 2 - 1) * d.plateJitter;
      const gap: number = Math.hypot(px - x, pz - z);
      second = Math.min(second, Math.max(gap, nearest));
      nearest = Math.min(nearest, gap);
    }
  }
  return Math.min(1, (second - nearest) / d.plateReach);
}

function byte(share: number): number {
  return Math.round(Math.min(1, Math.max(0, share)) * BYTE);
}

export function bakeLavaDetail(size: number = LAVA_DETAIL.size): LavaDetail {
  const d = LAVA_DETAIL;
  const heights: Float32Array = new Float32Array(size * size);
  const pixels: Uint8Array<ArrayBuffer> = new Uint8Array(size * size * DETAIL_LANES);
  for (let row: number = 0; row < size; row += 1) {
    for (let column: number = 0; column < size; column += 1) {
      const u: number = (column + 0.5) / size;
      const v: number = (row + 0.5) / size;
      const warpedU: number = u + (tiledNoise(u, v, d.warpCells, SALT.warpX) * 2 - 1) * d.warp;
      const warpedV: number = v + (tiledNoise(u, v, d.warpCells, SALT.warpZ) * 2 - 1) * d.warp;
      const at: number = row * size + column;
      const height: number = foldHeight(warpedU, warpedV);
      heights[at] = height;
      pixels[at * DETAIL_LANES + 2] = byte(height);
      pixels[at * DETAIL_LANES + 3] = byte(plateGap(warpedU, warpedV));
    }
  }
  const read = (column: number, row: number): number => heights[wrapped(row, size) * size + wrapped(column, size)] ?? 0;
  const scale: number = size / (4 * d.slopeMost);
  for (let row: number = 0; row < size; row += 1) {
    for (let column: number = 0; column < size; column += 1) {
      const at: number = (row * size + column) * DETAIL_LANES;
      pixels[at] = byte(0.5 + (read(column + 1, row) - read(column - 1, row)) * scale);
      pixels[at + 1] = byte(0.5 + (read(column, row + 1) - read(column, row - 1)) * scale);
    }
  }
  return { size, pixels };
}

const kept: { detail: LavaDetail | null } = { detail: null };

export function lavaDetail(): LavaDetail {
  kept.detail ??= bakeLavaDetail();
  return kept.detail;
}

export function foldAt(detail: LavaDetail, x: number, z: number, metres: number): number {
  const u: number = (x / metres) * detail.size - 0.5;
  const v: number = (z / metres) * detail.size - 0.5;
  const left: number = Math.floor(u);
  const top: number = Math.floor(v);
  const read = (column: number, row: number): number => (detail.pixels[(wrapped(row, detail.size) * detail.size + wrapped(column, detail.size)) * DETAIL_LANES + 2] ?? 0) / BYTE;
  const near: number = read(left, top) * (1 - u + left) + read(left + 1, top) * (u - left);
  const far: number = read(left, top + 1) * (1 - u + left) + read(left + 1, top + 1) * (u - left);
  return near * (1 - v + top) + far * (v - top);
}

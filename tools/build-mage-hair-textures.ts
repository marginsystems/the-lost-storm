import type { Accessor, Mesh, Primitive } from '@gltf-transform/core';
import { deflateSync } from 'node:zlib';

const COLOR_SIZE: number = 2048;
const NORMAL_SIZE: number = 1024;
const BLEED_PASSES: number = 18;
const TWO_PI: number = Math.PI * 2;

interface Island {
  readonly id: number;
  readonly u0: number;
  readonly u1: number;
  readonly v0: number;
  readonly v1: number;
  readonly kind: 'long' | 'side' | 'bang' | 'crown' | 'bangLeft' | 'bangRight' | 'inner';
}

interface BuiltTextures {
  readonly colorPng: Uint8Array;
  readonly normalPng: Uint8Array;
}

export interface LockStrip {
  readonly top: number;
  readonly bottom: number;
  readonly edges: readonly (readonly [left: number, right: number])[];
}

export const HAIR_ENDS = {
  clumps: 2.1,
  strands: 8.5,
  shortest: 0.74,
  clumpReach: 0.17,
  strandReach: 0.13,
  middleReach: 0.06,
  longest: 0.975,
  softAbove: 0.05,
  softBelow: 0.015,
  frayFrom: 0.38,
  frayTo: 0.9,
  frayDepth: 0.5,
  frayPitch: 11,
  frayAbove: 0.1,
  frayBelow: 0.04,
} as const;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t: number = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hash2(ix: number, iy: number): number {
  let n: number = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2(x: number, y: number): number {
  const ix: number = Math.floor(x);
  const iy: number = Math.floor(y);
  const fx: number = x - ix;
  const fy: number = y - iy;
  const ux: number = fx * fx * (3 - 2 * fx);
  const uy: number = fy * fy * (3 - 2 * fy);
  const a: number = hash2(ix, iy);
  const b: number = hash2(ix + 1, iy);
  const c: number = hash2(ix, iy + 1);
  const d: number = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

export function strandEnd(across: number, along: number, seed: number, frayed: boolean): number {
  const ends = HAIR_ENDS;
  const clump: number = valueNoise2((across + 1) * ends.clumps + seed, seed * 0.7);
  const strand: number = valueNoise2((across + 1) * ends.strands + seed * 1.9, seed * 1.3);
  const reach: number = Math.min(ends.longest, ends.shortest + clump * ends.clumpReach + strand * ends.strandReach + (1 - across * across) * ends.middleReach);
  const length: number = 1 - smoothstep(reach - ends.softAbove, reach + ends.softBelow, along);
  const bite: number = valueNoise2(along * ends.frayPitch + seed * 2.3, across < 0 ? seed : seed + 31) * ends.frayDepth * smoothstep(ends.frayFrom, ends.frayTo, along);
  if (bite === 0 || !frayed) return length;
  return length * smoothstep(bite - ends.frayAbove, bite + ends.frayBelow, 1 - Math.abs(across));
}

function periodicStrandNoise(angle: number, r: number, cycles: number, seed: number): number {
  const a: number = ((angle % TWO_PI) + TWO_PI) % TWO_PI;
  const pos: number = (a / TWO_PI) * cycles;
  const i0: number = Math.floor(pos) % cycles;
  const i1: number = (i0 + 1) % cycles;
  const f: number = pos - Math.floor(pos);
  const u: number = f * f * (3 - 2 * f);
  const ir: number = Math.floor(r);
  const fr: number = r - ir;
  const vr: number = fr * fr * (3 - 2 * fr);
  const n00: number = hash2(i0 + seed * 997, ir);
  const n10: number = hash2(i1 + seed * 997, ir);
  const n01: number = hash2(i0 + seed * 997, ir + 1);
  const n11: number = hash2(i1 + seed * 997, ir + 1);
  return lerp(lerp(n00, n10, u), lerp(n01, n11, u), vr);
}

export function paintedCorners(part: Primitive): number {
  const marked: unknown = part.getExtras()['paintedCorners'];
  return typeof marked === 'number' ? marked : part.getIndices()?.getCount() ?? 0;
}

function rasterizeMask(meshes: readonly Mesh[], size: number): Uint8Array {
  const mask: Uint8Array = new Uint8Array(size * size);
  const uv0: number[] = [0, 0];
  const uv1: number[] = [0, 0];
  const uv2: number[] = [0, 0];
  for (const mesh of meshes) {
    for (const prim of mesh.listPrimitives()) {
      const uv: Accessor | null = prim.getAttribute('TEXCOORD_0');
      const idx: Accessor | null = prim.getIndices();
      if (uv === null || idx === null) continue;
      for (let i: number = 0; i + 2 < paintedCorners(prim); i += 3) {
        uv.getElement(idx.getScalar(i), uv0);
        uv.getElement(idx.getScalar(i + 1), uv1);
        uv.getElement(idx.getScalar(i + 2), uv2);
        const x0: number = (uv0[0] ?? 0) * (size - 1);
        const y0: number = (uv0[1] ?? 0) * (size - 1);
        const x1: number = (uv1[0] ?? 0) * (size - 1);
        const y1: number = (uv1[1] ?? 0) * (size - 1);
        const x2: number = (uv2[0] ?? 0) * (size - 1);
        const y2: number = (uv2[1] ?? 0) * (size - 1);
        const minX: number = Math.max(0, Math.floor(Math.min(x0, x1, x2)) - 1);
        const maxX: number = Math.min(size - 1, Math.ceil(Math.max(x0, x1, x2)) + 1);
        const minY: number = Math.max(0, Math.floor(Math.min(y0, y1, y2)) - 1);
        const maxY: number = Math.min(size - 1, Math.ceil(Math.max(y0, y1, y2)) + 1);
        const denom: number = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
        if (Math.abs(denom) < 1e-8) continue;
        const invD: number = 1 / denom;
        for (let py: number = minY; py <= maxY; py += 1) {
          const cy: number = py + 0.5;
          for (let px: number = minX; px <= maxX; px += 1) {
            const cx: number = px + 0.5;
            const w0: number = ((y1 - y2) * (cx - x2) + (x2 - x1) * (cy - y2)) * invD;
            const w1: number = ((y2 - y0) * (cx - x2) + (x0 - x2) * (cy - y2)) * invD;
            const w2: number = 1 - w0 - w1;
            if (w0 >= -0.002 && w1 >= -0.002 && w2 >= -0.002) {
              mask[py * size + px] = 1;
            }
          }
        }
      }
    }
  }
  return mask;
}

function classifyIsland(u0: number, u1: number, v0: number, v1: number): Island['kind'] {
  const cu: number = (u0 + u1) * 0.5;
  const cv: number = (v0 + v1) * 0.5;
  if (cv > 0.905) return 'inner';
  if (cu < 0.375 && cv < 0.36) return 'crown';
  if (cu < 0.175 && cv >= 0.36 && cv < 0.60) return 'bangLeft';
  if (cu >= 0.13 && cu < 0.38 && cv >= 0.36 && cv < 0.60) return 'bangRight';
  if (cu >= 0.375 && cv < 0.60) return 'long';
  if (cu < 0.40 && cv >= 0.60) return 'side';
  return 'bang';
}

function detectIslands(mask: Uint8Array, size: number): { readonly islandMap: Int16Array; readonly islands: readonly Island[]; readonly rowMinX: Int16Array; readonly rowMaxX: Int16Array } {
  const islandMap: Int16Array = new Int16Array(size * size).fill(-1);
  const queue: Int32Array = new Int32Array(size * size);
  const islands: Island[] = [];
  for (let y: number = 0; y < size; y += 1) {
    for (let x: number = 0; x < size; x += 1) {
      const start: number = y * size + x;
      if (mask[start] === 0 || islandMap[start] !== -1) continue;
      const id: number = islands.length;
      let head: number = 0;
      let tail: number = 0;
      queue[tail++] = start;
      islandMap[start] = id;
      let x0: number = x;
      let x1: number = x;
      let y0: number = y;
      let y1: number = y;
      while (head < tail) {
        const p: number = queue[head++] ?? 0;
        const px: number = p % size;
        const py: number = (p - px) / size;
        if (px < x0) x0 = px;
        if (px > x1) x1 = px;
        if (py < y0) y0 = py;
        if (py > y1) y1 = py;
        if (px > 0 && mask[p - 1] === 1 && islandMap[p - 1] === -1) { islandMap[p - 1] = id; queue[tail++] = p - 1; }
        if (px + 1 < size && mask[p + 1] === 1 && islandMap[p + 1] === -1) { islandMap[p + 1] = id; queue[tail++] = p + 1; }
        if (py > 0 && mask[p - size] === 1 && islandMap[p - size] === -1) { islandMap[p - size] = id; queue[tail++] = p - size; }
        if (py + 1 < size && mask[p + size] === 1 && islandMap[p + size] === -1) { islandMap[p + size] = id; queue[tail++] = p + size; }
      }
      const u0: number = x0 / size;
      const u1: number = x1 / size;
      const v0: number = y0 / size;
      const v1: number = y1 / size;
      islands.push({ id, u0, u1, v0, v1, kind: classifyIsland(u0, u1, v0, v1) });
    }
  }

  const rowMinX: Int16Array = new Int16Array(islands.length * size).fill(size);
  const rowMaxX: Int16Array = new Int16Array(islands.length * size).fill(-1);
  for (let y: number = 0; y < size; y += 1) {
    for (let x: number = 0; x < size; x += 1) {
      const id: number = islandMap[y * size + x] ?? -1;
      if (id < 0) continue;
      const slot: number = id * size + y;
      if (x < (rowMinX[slot] ?? size)) rowMinX[slot] = x;
      if (x > (rowMaxX[slot] ?? -1)) rowMaxX[slot] = x;
    }
  }
  return { islandMap, islands, rowMinX, rowMaxX };
}

function emberRamp(shade: number): readonly [number, number, number] {
  const s: number = clamp(shade, 0, 1);
  const stops: readonly (readonly [number, number, number, number])[] = [
    [0.00, 148, 44, 34],
    [0.24, 198, 74, 54],
    [0.50, 240, 118, 86],
    [0.74, 254, 150, 108],
    [0.90, 255, 174, 126],
    [1.00, 255, 194, 148],
  ];
  for (let i: number = 0; i + 1 < stops.length; i += 1) {
    const a: readonly [number, number, number, number] | undefined = stops[i];
    const b: readonly [number, number, number, number] | undefined = stops[i + 1];
    if (a === undefined || b === undefined) continue;
    if (s <= b[0]) {
      const f: number = clamp((s - a[0]) / (b[0] - a[0]), 0, 1);
      return [
        Math.round(lerp(a[1], b[1], f)),
        Math.round(lerp(a[2], b[2], f)),
        Math.round(lerp(a[3], b[3], f)),
      ];
    }
  }
  return [255, 194, 148];
}

function sampleField(u: number, v: number, island: Island, px: number, py: number, size: number, rowMinX: Int16Array, rowMaxX: Int16Array): readonly [number, number] {
  const seed: number = island.id * 17.31;
  if (island.kind === 'crown') {
    const dx: number = u - 0.186;
    const dy: number = v - 0.092;
    const radius: number = Math.hypot(dx, dy);
    const angle: number = Math.atan2(dy, dx);
    const t: number = clamp(radius / 0.24, 0, 1);
    const swirl: number = angle + 0.06 * Math.sin(t * 5.0);
    const coarse: number = periodicStrandNoise(swirl, t * 2.2, 24, 3);
    const medium: number = periodicStrandNoise(swirl, t * 4.5, 96, 11);
    const fine: number = periodicStrandNoise(swirl, t * 8.0, 260, 29);
    const micro: number = periodicStrandNoise(swirl, t * 14.0, 480, 47);
    const height: number = coarse * 0.34 + medium * 0.34 + fine * 0.22 + micro * 0.10;
    const partShadow: number = lerp(0.58, 1.0, smoothstep(0.015, 0.19, t));
    const rimBlend: number = lerp(1.0, 0.88, smoothstep(0.62, 1.0, t));
    const haloJitter: number = (coarse - 0.5) * 0.14 + (medium - 0.5) * 0.06;
    const haloCenter: number = 0.38 + haloJitter;
    const halo: number = Math.exp(-Math.pow((t - haloCenter) / 0.13, 2)) * (0.20 + 0.22 * fine);
    const shade: number = clamp((0.28 + height * 0.44) * partShadow * rimBlend + halo, 0.04, 0.98);
    return [shade, height];
  }

  if (island.kind === 'bangLeft' || island.kind === 'bangRight') {
    const ox: number = island.kind === 'bangLeft' ? 0.055 : 0.252;
    const oy: number = island.kind === 'bangLeft' ? 0.415 : 0.382;
    const dx: number = u - ox;
    const dy: number = v - oy;
    const radius: number = Math.hypot(dx, dy);
    const angle: number = Math.atan2(dy, dx);
    const t: number = clamp(radius / 0.18, 0, 1);
    const sCoord: number = (angle / TWO_PI) * 180 + Math.sin(t * 6.0 + seed) * 1.4;
    const coarse: number = valueNoise2(sCoord * 0.14 + seed, t * 2.2);
    const medium: number = valueNoise2(sCoord * 0.48 + seed * 1.7, t * 4.2);
    const fine: number = valueNoise2(sCoord * 1.35 + seed * 2.3, t * 7.5);
    const micro: number = valueNoise2(sCoord * 2.70 + seed * 3.1, t * 12.0);
    const height: number = coarse * 0.34 + medium * 0.34 + fine * 0.22 + micro * 0.10;
    const rootAO: number = lerp(0.60, 1.0, smoothstep(0.02, 0.22, t));
    const tipSoft: number = lerp(1.0, 0.88, smoothstep(0.76, 1.0, t));
    const haloCenter: number = 0.48 + (coarse - 0.5) * 0.15;
    const halo: number = Math.exp(-Math.pow((t - haloCenter) / 0.14, 2)) * (0.18 + 0.20 * fine);
    const shade: number = clamp((0.28 + height * 0.45) * rootAO * tipSoft + halo, 0.05, 0.98);
    return [shade, height];
  }

  const slot: number = island.id * size + py;
  const rx0: number = rowMinX[slot] ?? px;
  const rx1: number = rowMaxX[slot] ?? px;
  const span: number = Math.max(4, rx1 - rx0);
  const sNorm: number = ((px - rx0) / span) * 2 - 1;
  const vSpan: number = Math.max(0.01, island.v1 - island.v0);
  const t: number = clamp((v - island.v0) / vSpan, 0, 1);

  const wave: number = Math.sin(t * 7.2 + seed) * 0.065 + Math.sin(t * 14.5 + sNorm * 2.4 + seed) * 0.025;
  const sFlow: number = sNorm + wave;
  const density: number = island.kind === 'inner' ? 0.55 : island.kind === 'bang' ? 0.85 : 1.0;

  const coarse: number = valueNoise2(sFlow * 4.6 * density + seed, t * 2.4);
  const medium: number = valueNoise2(sFlow * 16.0 * density + seed * 1.9, t * 4.6);
  const fine: number = valueNoise2(sFlow * 46.0 * density + seed * 2.7, t * 8.2);
  const micro: number = valueNoise2(sFlow * 96.0 * density + seed * 3.9, t * 14.0);
  const height: number = coarse * 0.34 + medium * 0.34 + fine * 0.22 + micro * 0.10;

  const rootFloor: number = island.kind === 'long' ? 0.82 : 0.62;
  const rootAO: number = lerp(rootFloor, 1.0, smoothstep(0.0, 0.16, t));
  const edgeAO: number = lerp(1.0, 0.76, smoothstep(0.70, 1.0, Math.abs(sNorm)));
  const tipFeather: number = lerp(1.0, 0.84 + 0.18 * fine, smoothstep(0.76, 1.0, t));

  const halo1Center: number = 0.26 + (coarse - 0.5) * 0.11 + (medium - 0.5) * 0.05;
  const halo1: number = Math.exp(-Math.pow((t - halo1Center) / 0.11, 2)) * (0.18 + 0.22 * fine);
  const halo2Center: number = 0.60 + (coarse - 0.5) * 0.12;
  const halo2: number = Math.exp(-Math.pow((t - halo2Center) / 0.15, 2)) * (0.10 + 0.12 * medium);
  const innerDim: number = island.kind === 'inner' ? 0.72 : 1.0;
  const haloMul: number = island.kind === 'inner' ? 0.35 : 1.0;

  const shade: number = clamp(((0.25 + height * 0.48) * rootAO * edgeAO * tipFeather + (halo1 + halo2) * haloMul) * innerDim, 0.03, 0.99);
  return [shade, height];
}

function lockEnd(v: number, island: Island, px: number, py: number, size: number, rowMinX: Int16Array, rowMaxX: Int16Array): number {
  if (island.kind !== 'long' && island.kind !== 'side' && island.kind !== 'bang') return 1;
  const slot: number = island.id * size + py;
  const left: number = rowMinX[slot] ?? px;
  const right: number = rowMaxX[slot] ?? px;
  const across: number = ((px - left) / Math.max(4, right - left)) * 2 - 1;
  return strandEnd(across, clamp((v - island.v0) / Math.max(0.01, island.v1 - island.v0), 0, 1), island.id * 17.31, island.kind === 'long');
}

function dilateRgba(buf: Uint8Array, mask: Uint8Array, size: number, passes: number): void {
  let active: Uint8Array = Uint8Array.from(mask);
  const nextActive: Uint8Array = new Uint8Array(size * size);
  const copy: Uint8Array = new Uint8Array(buf.length);
  for (let pass: number = 0; pass < passes; pass += 1) {
    copy.set(buf);
    nextActive.set(active);
    let filled: number = 0;
    for (let y: number = 0; y < size; y += 1) {
      for (let x: number = 0; x < size; x += 1) {
        const i: number = y * size + x;
        if (active[i] === 1) continue;
        let r: number = 0;
        let g: number = 0;
        let b: number = 0;
        let a: number = 0;
        let cnt: number = 0;
        for (let dy: number = -1; dy <= 1; dy += 1) {
          const ny: number = y + dy;
          if (ny < 0 || ny >= size) continue;
          for (let dx: number = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            const nx: number = x + dx;
            if (nx < 0 || nx >= size) continue;
            const ni: number = ny * size + nx;
            if (active[ni] === 0) continue;
            const off: number = ni * 4;
            r += copy[off] ?? 0;
            g += copy[off + 1] ?? 0;
            b += copy[off + 2] ?? 0;
            a += copy[off + 3] ?? 0;
            cnt += 1;
          }
        }
        if (cnt > 0) {
          const off: number = i * 4;
          buf[off] = Math.round(r / cnt);
          buf[off + 1] = Math.round(g / cnt);
          buf[off + 2] = Math.round(b / cnt);
          buf[off + 3] = Math.round(a / cnt);
          nextActive[i] = 1;
          filled += 1;
        }
      }
    }
    active = Uint8Array.from(nextActive);
    if (filled === 0) break;
  }
}

function dilateFloat(field: Float32Array, mask: Uint8Array, size: number, passes: number): void {
  let active: Uint8Array = Uint8Array.from(mask);
  const nextActive: Uint8Array = new Uint8Array(size * size);
  const copy: Float32Array = new Float32Array(field.length);
  for (let pass: number = 0; pass < passes; pass += 1) {
    copy.set(field);
    nextActive.set(active);
    let filled: number = 0;
    for (let y: number = 0; y < size; y += 1) {
      for (let x: number = 0; x < size; x += 1) {
        const i: number = y * size + x;
        if (active[i] === 1) continue;
        let sum: number = 0;
        let cnt: number = 0;
        for (let dy: number = -1; dy <= 1; dy += 1) {
          const ny: number = y + dy;
          if (ny < 0 || ny >= size) continue;
          for (let dx: number = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            const nx: number = x + dx;
            if (nx < 0 || nx >= size) continue;
            const ni: number = ny * size + nx;
            if (active[ni] === 0) continue;
            sum += copy[ni] ?? 0;
            cnt += 1;
          }
        }
        if (cnt > 0) {
          field[i] = sum / cnt;
          nextActive[i] = 1;
          filled += 1;
        }
      }
    }
    active = Uint8Array.from(nextActive);
    if (filled === 0) break;
  }
}

const CRC_TABLE: Uint32Array = (() => {
  const table: Uint32Array = new Uint32Array(256);
  for (let n: number = 0; n < 256; n += 1) {
    let c: number = n;
    for (let k: number = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c: number = 0xffffffff;
  for (let i: number = 0; i < bytes.length; i += 1) {
    c = (CRC_TABLE[(c ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out: Uint8Array = new Uint8Array(12 + data.length);
  const view: DataView = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i: number = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

function encodePngRgba(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const stride: number = width * 4;
  const raw: Uint8Array = new Uint8Array(height * (stride + 1));
  for (let y: number = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr: Uint8Array = new Uint8Array(13);
  const iv: DataView = new DataView(ihdr.buffer);
  iv.setUint32(0, width, false);
  iv.setUint32(4, height, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig: Uint8Array = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const c1: Uint8Array = pngChunk('IHDR', ihdr);
  const c2: Uint8Array = pngChunk('IDAT', new Uint8Array(deflateSync(raw, { level: 6 })));
  const c3: Uint8Array = pngChunk('IEND', new Uint8Array(0));
  const out: Uint8Array = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  let off: number = 0;
  for (const part of [sig, c1, c2, c3]) {
    out.set(part, off);
    off += part.length;
  }
  return out;
}

export function longLockStrips(meshes: readonly Mesh[]): readonly LockStrip[] {
  const { islands, rowMinX, rowMaxX } = detectIslands(rasterizeMask(meshes, COLOR_SIZE), COLOR_SIZE);
  return islands.filter((island: Island): boolean => island.kind === 'long').map((island: Island): LockStrip => {
    const first: number = Math.round(island.v0 * COLOR_SIZE);
    const count: number = Math.round(island.v1 * COLOR_SIZE) - first + 1;
    return {
      top: island.v0,
      bottom: island.v1,
      edges: Array.from({ length: count }, (_: unknown, row: number): readonly [number, number] => {
        const slot: number = island.id * COLOR_SIZE + first + row;
        return [((rowMinX[slot] ?? 0) + 1.5) / COLOR_SIZE, ((rowMaxX[slot] ?? 0) - 0.5) / COLOR_SIZE];
      }),
    };
  });
}

export function buildMageHairTextures(meshes: readonly Mesh[]): BuiltTextures {
  const mask: Uint8Array = rasterizeMask(meshes, COLOR_SIZE);
  const { islandMap, islands, rowMinX, rowMaxX } = detectIslands(mask, COLOR_SIZE);

  const colorBuf: Uint8Array = new Uint8Array(COLOR_SIZE * COLOR_SIZE * 4);
  const heightField: Float32Array = new Float32Array(COLOR_SIZE * COLOR_SIZE).fill(0.5);

  for (let y: number = 0; y < COLOR_SIZE; y += 1) {
    const v: number = (y + 0.5) / COLOR_SIZE;
    for (let x: number = 0; x < COLOR_SIZE; x += 1) {
      const idx: number = y * COLOR_SIZE + x;
      const off: number = idx * 4;
      colorBuf[off] = 198;
      colorBuf[off + 1] = 74;
      colorBuf[off + 2] = 54;
      colorBuf[off + 3] = 255;
      const id: number = islandMap[idx] ?? -1;
      if (id < 0) continue;
      const island: Island | undefined = islands[id];
      if (island === undefined) continue;
      const u: number = (x + 0.5) / COLOR_SIZE;
      const [shade, height] = sampleField(u, v, island, x, y, COLOR_SIZE, rowMinX, rowMaxX);
      const [r, g, b] = emberRamp(shade);
      colorBuf[off] = r;
      colorBuf[off + 1] = g;
      colorBuf[off + 2] = b;
      colorBuf[off + 3] = Math.round(lockEnd(v, island, x, y, COLOR_SIZE, rowMinX, rowMaxX) * 255);
      heightField[idx] = height;
    }
  }

  dilateRgba(colorBuf, mask, COLOR_SIZE, BLEED_PASSES);
  dilateFloat(heightField, mask, COLOR_SIZE, 6);

  const normMask: Uint8Array = new Uint8Array(NORMAL_SIZE * NORMAL_SIZE);
  const normHeight: Float32Array = new Float32Array(NORMAL_SIZE * NORMAL_SIZE);
  const scale: number = COLOR_SIZE / NORMAL_SIZE;
  for (let y: number = 0; y < NORMAL_SIZE; y += 1) {
    for (let x: number = 0; x < NORMAL_SIZE; x += 1) {
      let sum: number = 0;
      let any: number = 0;
      for (let sy: number = 0; sy < scale; sy += 1) {
        for (let sx: number = 0; sx < scale; sx += 1) {
          const si: number = (y * scale + sy) * COLOR_SIZE + (x * scale + sx);
          sum += heightField[si] ?? 0.5;
          if (mask[si] === 1) any = 1;
        }
      }
      normHeight[y * NORMAL_SIZE + x] = sum / (scale * scale);
      normMask[y * NORMAL_SIZE + x] = any;
    }
  }

  const normalBuf: Uint8Array = new Uint8Array(NORMAL_SIZE * NORMAL_SIZE * 4);
  const strength: number = 2.05;
  for (let y: number = 0; y < NORMAL_SIZE; y += 1) {
    const ym: number = Math.max(0, y - 1);
    const yp: number = Math.min(NORMAL_SIZE - 1, y + 1);
    const nv: number = (y + 0.5) / NORMAL_SIZE;
    for (let x: number = 0; x < NORMAL_SIZE; x += 1) {
      const xm: number = Math.max(0, x - 1);
      const xp: number = Math.min(NORMAL_SIZE - 1, x + 1);
      const idx: number = y * NORMAL_SIZE + x;
      const off: number = idx * 4;
      if (normMask[idx] === 0) {
        normalBuf[off] = 128;
        normalBuf[off + 1] = 128;
        normalBuf[off + 2] = 255;
        normalBuf[off + 3] = 255;
        continue;
      }
      const nu: number = (x + 0.5) / NORMAL_SIZE;
      const crownDamp: number = smoothstep(0.012, 0.048, Math.hypot(nu - 0.186, nv - 0.092));
      const bangLDamp: number = smoothstep(0.008, 0.032, Math.hypot(nu - 0.055, nv - 0.415));
      const bangRDamp: number = smoothstep(0.008, 0.032, Math.hypot(nu - 0.252, nv - 0.382));
      const localStrength: number = strength * crownDamp * bangLDamp * bangRDamp;
      const hL: number = normHeight[y * NORMAL_SIZE + xm] ?? 0.5;
      const hR: number = normHeight[y * NORMAL_SIZE + xp] ?? 0.5;
      const hU: number = normHeight[ym * NORMAL_SIZE + x] ?? 0.5;
      const hD: number = normHeight[yp * NORMAL_SIZE + x] ?? 0.5;
      const dx: number = (hL - hR) * localStrength;
      const dy: number = (hD - hU) * localStrength;
      const len: number = Math.hypot(dx, dy, 1);
      normalBuf[off] = Math.round((dx / len * 0.5 + 0.5) * 255);
      normalBuf[off + 1] = Math.round((dy / len * 0.5 + 0.5) * 255);
      normalBuf[off + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      normalBuf[off + 3] = 255;
    }
  }

  const colorPng: Uint8Array = encodePngRgba(colorBuf, COLOR_SIZE, COLOR_SIZE);
  const normalPng: Uint8Array = encodePngRgba(normalBuf, NORMAL_SIZE, NORMAL_SIZE);
  return { colorPng, normalPng };
}

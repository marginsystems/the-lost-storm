export const LAVA_FIELD = {
  size: 384,
  metres: 24,
  turn: 0.41,
  warpCells: 5,
  warp: 1.1,
  fineWarpCells: 13,
  fineWarp: 0.3,
  riverCells: 5,
  riverFineCells: 11,
  riverFine: 0.22,
  riverWidth: 0.05,
  branchCells: 7,
  branchFineCells: 15,
  branchWidth: 0.034,
  branchSink: 0.05,
  flatSlope: 0.075,
  swellCells: 9,
  swell: 0.34,
  raggedCells: 48,
  ragged: 0.075,
  join: 0.3,
  most: 1.5,
  levelStretch: 2.7,
  levelCells: 5,
  levelSpan: 0.7,
  crustPinch: 0.45,
  crustClose: 2.4,
} as const;

export const FIELD_LANES = 4;

export interface LavaField {
  readonly size: number;
  readonly values: Float32Array;
}

export interface LavaSample {
  readonly inside: number;
  readonly flowX: number;
  readonly flowZ: number;
  readonly level: number;
}

interface Stream {
  readonly inside: number;
  readonly flowX: number;
  readonly flowZ: number;
}

const HASH = { a: 374761393, b: 668265263, c: 1274126177, d: 2246822519, span: 4294967296 } as const;
const SALT = { warpX: 11, warpZ: 13, fineX: 17, fineZ: 19, river: 23, riverFine: 29, branch: 31, branchFine: 37, swell: 41, ragged: 43, level: 47 } as const;

function wrapped(value: number, span: number): number {
  return ((value % span) + span) % span;
}

export function lavaHash(x: number, z: number, salt: number): number {
  let value: number = Math.imul(x, HASH.a) ^ Math.imul(z, HASH.b) ^ Math.imul(salt, HASH.c);
  value = Math.imul(value ^ (value >>> 13), HASH.d);
  value = Math.imul(value ^ (value >>> 16), HASH.c);
  return ((value ^ (value >>> 15)) >>> 0) / HASH.span;
}

function eased(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function tiledNoise(u: number, v: number, cells: number, salt: number): number {
  const x: number = u * cells;
  const z: number = v * cells;
  const left: number = Math.floor(x);
  const top: number = Math.floor(z);
  const fx: number = eased(x - left);
  const fz: number = eased(z - top);
  const x0: number = wrapped(left, cells);
  const x1: number = wrapped(left + 1, cells);
  const z0: number = wrapped(top, cells);
  const z1: number = wrapped(top + 1, cells);
  const near: number = lavaHash(x0, z0, salt) * (1 - fx) + lavaHash(x1, z0, salt) * fx;
  const far: number = lavaHash(x0, z1, salt) * (1 - fx) + lavaHash(x1, z1, salt) * fx;
  return near * (1 - fz) + far * fz;
}

export function joined(a: number, b: number, soft: number): number {
  const blend: number = Math.max(soft - Math.abs(a - b), 0) / soft;
  return Math.max(a, b) + blend * blend * soft * 0.25;
}

interface Plane {
  readonly values: Float32Array;
  readonly size: number;
}

function plane(size: number, valueAt: (u: number, v: number) => number): Plane {
  const values: Float32Array = new Float32Array(size * size);
  for (let row: number = 0; row < size; row += 1) {
    for (let column: number = 0; column < size; column += 1) values[row * size + column] = valueAt((column + 0.5) / size, (row + 0.5) / size);
  }
  return { values, size };
}

function warpedU(u: number, v: number): number {
  const f = LAVA_FIELD;
  return u + ((tiledNoise(u, v, f.warpCells, SALT.warpX) * 2 - 1) * f.warp + (tiledNoise(u, v, f.fineWarpCells, SALT.fineX) * 2 - 1) * f.fineWarp) / f.metres;
}

function warpedV(u: number, v: number): number {
  const f = LAVA_FIELD;
  return v + ((tiledNoise(u, v, f.warpCells, SALT.warpZ) * 2 - 1) * f.warp + (tiledNoise(u, v, f.fineWarpCells, SALT.fineZ) * 2 - 1) * f.fineWarp) / f.metres;
}

function streamPlane(size: number, cells: number, fineCells: number, salt: number, fineSalt: number): Plane {
  const fine: number = LAVA_FIELD.riverFine;
  return plane(size, (u: number, v: number): number => {
    const x: number = warpedU(u, v);
    const z: number = warpedV(u, v);
    return tiledNoise(x, z, cells, salt) * (1 - fine) + tiledNoise(x, z, fineCells, fineSalt) * fine - 0.5;
  });
}

function streamAt(from: Plane, column: number, row: number, width: number): Stream {
  const { size, values } = from;
  const step: number = (2 * LAVA_FIELD.metres) / size;
  const read = (c: number, r: number): number => values[wrapped(r, size) * size + wrapped(c, size)] ?? 0;
  const slopeX: number = (read(column + 1, row) - read(column - 1, row)) / step;
  const slopeZ: number = (read(column, row + 1) - read(column, row - 1)) / step;
  const steep: number = Math.hypot(slopeX, slopeZ);
  const reach: number = Math.hypot(steep, LAVA_FIELD.flatSlope);
  return { inside: (width - Math.abs(read(column, row))) / reach, flowX: -slopeZ / reach, flowZ: slopeX / reach };
}

export function bakeLavaField(size: number = LAVA_FIELD.size): LavaField {
  const f = LAVA_FIELD;
  const river: Plane = streamPlane(size, f.riverCells, f.riverFineCells, SALT.river, SALT.riverFine);
  const branch: Plane = streamPlane(size, f.branchCells, f.branchFineCells, SALT.branch, SALT.branchFine);
  const values: Float32Array = new Float32Array(size * size * FIELD_LANES);
  for (let row: number = 0; row < size; row += 1) {
    for (let column: number = 0; column < size; column += 1) {
      const u: number = (column + 0.5) / size;
      const v: number = (row + 0.5) / size;
      const main: Stream = streamAt(river, column, row, f.riverWidth);
      const side: Stream = streamAt(branch, column, row, f.branchWidth);
      const sideInside: number = side.inside - f.branchSink;
      const share: number = eased(Math.min(1, Math.max(0, 0.5 + (main.inside - sideInside) / (2 * f.join))));
      const swell: number = (tiledNoise(u, v, f.swellCells, SALT.swell) * 2 - 1) * f.swell;
      const ragged: number = (tiledNoise(u, v, f.raggedCells, SALT.ragged) * 2 - 1) * f.ragged;
      const at: number = (row * size + column) * FIELD_LANES;
      values[at] = Math.min(f.most, Math.max(-f.most, joined(main.inside, sideInside, f.join) + swell + ragged));
      values[at + 1] = main.flowX * share + side.flowX * (1 - share);
      values[at + 2] = main.flowZ * share + side.flowZ * (1 - share);
      values[at + 3] = tiledNoise(u, v, f.levelCells, SALT.level);
    }
  }
  return { size, values };
}

const kept: { field: LavaField | null } = { field: null };

export function lavaField(): LavaField {
  kept.field ??= bakeLavaField();
  return kept.field;
}

const TURN: { readonly cos: number; readonly sin: number } = { cos: Math.cos(LAVA_FIELD.turn), sin: Math.sin(LAVA_FIELD.turn) };

function tapped(field: LavaField, x: number, z: number, stretch: number, lane: number): number {
  const span: number = LAVA_FIELD.metres * stretch;
  const u: number = ((x * TURN.cos - z * TURN.sin) / span) * field.size - 0.5;
  const v: number = ((x * TURN.sin + z * TURN.cos) / span) * field.size - 0.5;
  const left: number = Math.floor(u);
  const top: number = Math.floor(v);
  const fu: number = u - left;
  const fv: number = v - top;
  const read = (column: number, row: number): number => field.values[(wrapped(row, field.size) * field.size + wrapped(column, field.size)) * FIELD_LANES + lane] ?? 0;
  return (read(left, top) * (1 - fu) + read(left + 1, top) * fu) * (1 - fv) + (read(left, top + 1) * (1 - fu) + read(left + 1, top + 1) * fu) * fv;
}

export function sampleLava(field: LavaField, x: number, z: number): LavaSample {
  const alongU: number = tapped(field, x, z, 1, 1);
  const alongV: number = tapped(field, x, z, 1, 2);
  return {
    inside: tapped(field, x, z, 1, 0),
    flowX: alongU * TURN.cos + alongV * TURN.sin,
    flowZ: alongV * TURN.cos - alongU * TURN.sin,
    level: (tapped(field, x, z, LAVA_FIELD.levelStretch, 3) - 0.5) * LAVA_FIELD.levelSpan,
  };
}

export function crustPinched(crust: number): number {
  const bare: number = 1 - crust;
  return bare * LAVA_FIELD.crustPinch + bare ** 6 * LAVA_FIELD.crustClose;
}

export function veinDepth(field: LavaField, x: number, z: number, crust: number): number {
  const sample: LavaSample = sampleLava(field, x, z);
  return sample.inside + sample.level - crustPinched(crust);
}

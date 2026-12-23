export interface StormPlan {
  readonly width: number;
  readonly height: number;
  readonly rows: number;
  readonly slices: number;
  readonly seed: number;
  readonly mirrored: boolean;
}

export interface Picture {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
}

export interface Grid {
  readonly columns: number;
  readonly rows: number;
  readonly slices: number;
  readonly values: Float32Array;
}

type Colour = readonly [number, number, number];

export const STORM_BANKS: Readonly<Record<'left' | 'right', StormPlan>> = {
  left: { width: 1000, height: 1250, rows: 416, slices: 60, seed: 7, mirrored: false },
  right: { width: 1000, height: 1250, rows: 416, slices: 60, seed: 23, mirrored: true },
};

export const STORM_CLOUDS = {
  depth: 0.42,
  edge: { front: 0.2, back: 0.6, sway: 0.2, swayScale: 2.3, softness: 0.1, window: 0.1 },
  shape: { scale: 4.2, octaves: 6, gain: 0.5, lacunarity: 2.03, warp: 0.5, warpScale: 2.6, contrast: 4.6, puff: 0.6, swell: 1.7 },
  detail: { scale: 34, octaves: 4, gain: 0.55, erode: 0.42 },
  light: { absorb: 36, spread: 0.9, back: 0.55, far: 0.36, reach: 0.72 },
  view: { absorb: 80, steps: 64, clear: 0.012 },
  sky: [30, 40, 57],
  deep: [6, 9, 15],
  glow: [206, 220, 236],
  power: 2.1,
  highlight: 1.15,
} as const;

const LATTICE = { size: 64, mask: 63 } as const;
const HASH = { x: 374_761_393, y: 668_265_263, seed: 982_451_653, mix: 1_274_126_177, range: 4_294_967_296 } as const;

function hash(x: number, y: number, seed: number): number {
  let value: number = Math.imul(x, HASH.x) + Math.imul(y, HASH.y) + Math.imul(seed, HASH.seed);
  value = Math.imul(value ^ (value >>> 13), HASH.mix);
  return ((value ^ (value >>> 16)) >>> 0) / HASH.range;
}

export function smoothstep(from: number, to: number, value: number): number {
  const share: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
}

function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

export type Noise = (x: number, y: number, z: number) => number;

export function latticeNoise(seed: number): Noise {
  const { size, mask } = LATTICE;
  const values: Float32Array = Float32Array.from({ length: size * size * size }, (_: unknown, index: number): number => hash(index, index >>> 9, seed));
  const at = (x: number, y: number, z: number): number => values[((z & mask) * size + (y & mask)) * size + (x & mask)] ?? 0;
  return (x: number, y: number, z: number): number => {
    const left: number = Math.floor(x);
    const top: number = Math.floor(y);
    const near: number = Math.floor(z);
    const across: number = smoothstep(0, 1, x - left);
    const down: number = smoothstep(0, 1, y - top);
    const inward: number = smoothstep(0, 1, z - near);
    const slice = (depth: number): number => mix(mix(at(left, top, depth), at(left + 1, top, depth), across), mix(at(left, top + 1, depth), at(left + 1, top + 1, depth), across), down);
    return mix(slice(near), slice(near + 1), inward);
  };
}

interface Octaves {
  readonly octaves: number;
  readonly gain: number;
}

export function layered(noise: Noise, x: number, y: number, z: number, { octaves, gain }: Octaves): number {
  let total: number = 0;
  let weight: number = 1;
  let weights: number = 0;
  let scale: number = 1;
  for (let octave: number = 0; octave < octaves; octave += 1) {
    total += noise(x * scale + octave * 17.3, y * scale + octave * 9.1, z * scale + octave * 5.7) * weight;
    weights += weight;
    weight *= gain;
    scale *= STORM_CLOUDS.shape.lacunarity;
  }
  return total / weights;
}

export function puffed(noise: Noise, x: number, y: number, z: number, { octaves, gain }: Octaves): number {
  const { lacunarity, puff, swell } = STORM_CLOUDS.shape;
  let total: number = 0;
  let weight: number = 1;
  let weights: number = 0;
  let scale: number = 1;
  for (let octave: number = 0; octave < octaves; octave += 1) {
    const plain: number = noise(x * scale + octave * 17.3, y * scale + octave * 9.1, z * scale + octave * 5.7);
    const round: number = Math.min(1, Math.abs(2 * plain - 1) * swell);
    total += (octave === 0 ? plain : mix(plain, round, puff)) * weight;
    weights += weight;
    weight *= gain;
    scale *= lacunarity;
  }
  return total / weights;
}

export function stormDensity(plan: StormPlan, noise: Noise): Grid {
  const columns: number = Math.round((plan.rows * plan.width) / plan.height);
  const { rows, slices } = plan;
  const { edge, shape, depth } = STORM_CLOUDS;
  const values: Float32Array = new Float32Array(columns * rows * slices);
  const wide: number = plan.width / plan.height;
  let index: number = 0;
  for (let slice: number = 0; slice < slices; slice += 1) {
    const z: number = (slice / slices) * depth;
    for (let row: number = 0; row < rows; row += 1) {
      const y: number = row / rows;
      const sway: number = layered(noise, y * edge.swayScale, z * edge.swayScale * 2, 31.7, shape) - 0.5;
      const rim: number = mix(edge.front, edge.back, slice / slices) + sway * edge.sway * 2;
      for (let column: number = 0; column < columns; column += 1) {
        const x: number = (column / columns) * wide;
        const wx: number = noise(x * shape.warpScale, y * shape.warpScale, z * shape.warpScale + 40) - 0.5;
        const wy: number = noise(x * shape.warpScale, y * shape.warpScale, z * shape.warpScale + 80) - 0.5;
        const cloud: number = puffed(noise, x * shape.scale + wx * shape.warp * 2, y * shape.scale + wy * shape.warp * 2, z * shape.scale, shape);
        const inside: number = (rim - x) / edge.softness;
        values[index] = Math.min(1, Math.max(0, inside * 0.5 + (cloud - 0.5) * shape.contrast)) * smoothstep(wide, wide - edge.window, x);
        index += 1;
      }
    }
  }
  return { columns, rows, slices, values };
}

export function gapLight({ columns, rows, slices, values }: Grid): Grid {
  const { absorb, spread, back } = STORM_CLOUDS.light;
  const lit: Float32Array = new Float32Array(values.length);
  const at = (column: number, row: number, slice: number): number => ((Math.min(slices - 1, Math.max(0, slice)) * rows + Math.min(rows - 1, Math.max(0, row))) * columns + column);
  for (let column: number = columns - 1; column >= 0; column -= 1) {
    for (let slice: number = 0; slice < slices; slice += 1) {
      for (let row: number = 0; row < rows; row += 1) {
        const here: number = at(column, row, slice);
        const from: number = Math.min(columns - 1, column + 1);
        const read = (rowBy: number, sliceBy: number): number => (column === columns - 1 ? 1 : (lit[at(from, row + rowBy, slice + sliceBy)] ?? 0));
        const straight: number = mix(read(0, 0), read(0, 1), back);
        const around: number = (read(-1, 0) + read(1, 0) + read(0, -1) + read(0, 1)) / 4;
        lit[here] = mix(straight, around, spread) * Math.exp((-absorb * (values[here] ?? 0)) / columns);
      }
    }
  }
  return { columns, rows, slices, values: lit };
}

type Weights = readonly [number, number, number];

function rounded(share: number): Weights {
  return [0.5 * (0.5 - share) ** 2, 0.75 - share ** 2, 0.5 * (0.5 + share) ** 2];
}

export function sampled({ columns, rows, slices, values }: Grid, x: number, y: number, z: number): number {
  const column: number = Math.min(columns - 2, Math.max(1, Math.round(x)));
  const row: number = Math.min(rows - 2, Math.max(1, Math.round(y)));
  const slice: number = Math.min(slices - 1.001, Math.max(0, z));
  const near: number = Math.floor(slice);
  const [before, here, after]: Weights = rounded(Math.min(0.5, Math.max(-0.5, x - column)));
  const down: Weights = rounded(Math.min(0.5, Math.max(-0.5, y - row)));
  const plane = (depth: number): number => {
    let sum: number = 0;
    for (let dy: number = 0; dy < 3; dy += 1) {
      const line: number = (depth * rows + row + dy - 1) * columns + column - 1;
      sum += (down[dy] ?? 0) * ((values[line] ?? 0) * before + (values[line + 1] ?? 0) * here + (values[line + 2] ?? 0) * after);
    }
    return sum;
  };
  return mix(plane(near), plane(near + 1), slice - near);
}

interface Seen {
  readonly colour: Colour;
  readonly alpha: number;
}

function lookThrough(noise: Noise, density: Grid, light: Grid, across: number, down: number, wide: number): Seen {
  const { view, detail, depth, sky, deep, glow, power, highlight, light: beam } = STORM_CLOUDS;
  const near: number = mix(beam.far, 1, smoothstep(0, beam.reach, across));
  let clear: number = 1;
  const sum: [number, number, number] = [0, 0, 0];
  for (let step: number = 0; step < view.steps && clear > view.clear; step += 1) {
    const share: number = (step + 0.5) / view.steps;
    const coarse: number = sampled(density, across * density.columns, down * density.rows, share * density.slices);
    if (coarse <= 0) continue;
    const ragged: number = layered(noise, across * wide * detail.scale, down * detail.scale, share * depth * detail.scale, detail);
    const body: number = Math.max(0, coarse - ragged * detail.erode * (1 - coarse * 0.7));
    if (body <= 0) continue;
    const lit: number = sampled(light, across * light.columns, down * light.rows, share * light.slices);
    const strength: number = near * Math.min(highlight, lit ** (1 / power) * mix(1, 0.7, body));
    const shade: number = smoothstep(0, 1, share * 0.6 + across * 0.5);
    const taken: number = clear * (1 - Math.exp((-view.absorb * body) / view.steps));
    for (const channel of [0, 1, 2] as const) sum[channel] += taken * mix(mix(deep[channel], sky[channel], shade), glow[channel], strength * strength);
    clear -= taken;
  }
  const alpha: number = clear <= view.clear ? 1 : 1 - clear;
  const whole: number = Math.max(1 - clear, 1 / 255);
  return { colour: [sum[0] / whole, sum[1] / whole, sum[2] / whole], alpha };
}

export function stormBank(plan: StormPlan): Picture {
  const noise: Noise = latticeNoise(plan.seed);
  const density: Grid = stormDensity(plan, noise);
  const light: Grid = gapLight(density);
  const pixels: Uint8Array = new Uint8Array(plan.width * plan.height * 4);
  for (let row: number = 0; row < plan.height; row += 1) {
    for (let column: number = 0; column < plan.width; column += 1) {
      const { colour, alpha }: Seen = lookThrough(noise, density, light, column / plan.width, row / plan.height, plan.width / plan.height);
      const grain: number = hash(column, row, plan.seed) - 0.5;
      const at: number = (row * plan.width + (plan.mirrored ? plan.width - 1 - column : column)) * 4;
      for (const channel of [0, 1, 2] as const) pixels[at + channel] = Math.min(255, Math.max(0, Math.round(colour[channel] + grain)));
      pixels[at + 3] = Math.round(alpha * 255);
    }
  }
  return { width: plan.width, height: plan.height, pixels };
}

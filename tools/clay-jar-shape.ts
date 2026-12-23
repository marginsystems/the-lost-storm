export interface ProfilePoint {
  readonly radius: number;
  readonly y: number;
}

export interface JarEar {
  readonly angle: number;
  readonly low: number;
  readonly high: number;
  readonly reach: number;
  readonly radius: number;
}

export interface JarPlan {
  readonly strips: readonly (readonly ProfilePoint[])[];
  readonly ears: readonly JarEar[];
  readonly sides: number;
  readonly wobble: number;
  readonly thumbs: { readonly at: number; readonly band: number; readonly count: number; readonly depth: number };
}

export interface JarMesh {
  readonly positions: Float32Array<ArrayBuffer>;
  readonly normals: Float32Array<ArrayBuffer>;
  readonly indices: Uint16Array<ArrayBuffer>;
}

interface JarParts {
  readonly positions: number[];
  readonly normals: number[];
  readonly indices: number[];
}

type Triple = readonly [number, number, number];

const EAR: { readonly steps: number; readonly sides: number; readonly sink: number } = { steps: 6, sides: 5, sink: 0.012 };

function unit([x, y, z]: Triple): Triple {
  const length: number = Math.hypot(x, y, z);
  return length > 0 ? [x / length, y / length, z / length] : [0, 1, 0];
}

function radiusAt(plan: JarPlan, point: ProfilePoint, angle: number): number {
  const { at, band, count, depth }: JarPlan['thumbs'] = plan.thumbs;
  const near: number = Math.max(0, 1 - Math.abs(point.y - at) / band);
  const leaning: number = 1 + plan.wobble * Math.sin(angle * 2 + point.y * 5) * Math.min(1, point.radius * 5);
  return point.radius * leaning - depth * near * (0.5 + 0.5 * Math.cos(angle * count));
}

function turn(plan: JarPlan, strip: readonly ProfilePoint[], parts: JarParts): void {
  const first: number = parts.positions.length / 3;
  const row: number = plan.sides + 1;
  strip.forEach((point: ProfilePoint, index: number): void => {
    const before: ProfilePoint = strip[Math.max(0, index - 1)] ?? point;
    const after: ProfilePoint = strip[Math.min(strip.length - 1, index + 1)] ?? point;
    const out: number = after.y - before.y;
    const up: number = before.radius - after.radius;
    for (let side: number = 0; side <= plan.sides; side += 1) {
      const angle: number = (side % plan.sides) / plan.sides * Math.PI * 2;
      const radius: number = radiusAt(plan, point, angle);
      parts.positions.push(Math.sin(angle) * radius, point.y, Math.cos(angle) * radius);
      parts.normals.push(...unit([Math.sin(angle) * out, up, Math.cos(angle) * out]));
    }
  });
  for (let ring: number = 0; ring + 1 < strip.length; ring += 1) {
    for (let side: number = 0; side < plan.sides; side += 1) {
      const a: number = first + ring * row + side;
      if ((strip[ring]?.radius ?? 0) > 0) parts.indices.push(a, a + 1, a + row);
      if ((strip[ring + 1]?.radius ?? 0) > 0) parts.indices.push(a + 1, a + row + 1, a + row);
    }
  }
}

export function wallRadius(plan: JarPlan, y: number): number {
  const wall: readonly ProfilePoint[] = plan.strips[0] ?? [];
  for (let index: number = 0; index + 1 < wall.length; index += 1) {
    const low: ProfilePoint | undefined = wall[index];
    const high: ProfilePoint | undefined = wall[index + 1];
    if (low === undefined || high === undefined || y < low.y || y > high.y || high.y === low.y) continue;
    return low.radius + (high.radius - low.radius) * (y - low.y) / (high.y - low.y);
  }
  return 0;
}

function bend(plan: JarPlan, ear: JarEar, parts: JarParts): void {
  const first: number = parts.positions.length / 3;
  const row: number = EAR.sides + 1;
  const out: Triple = [Math.sin(ear.angle), 0, Math.cos(ear.angle)];
  const across: Triple = [Math.cos(ear.angle), 0, -Math.sin(ear.angle)];
  for (let step: number = 0; step <= EAR.steps; step += 1) {
    const share: number = step / EAR.steps;
    const y: number = ear.low + (ear.high - ear.low) * share;
    const arch: number = Math.sin(share * Math.PI);
    const away: number = wallRadius(plan, y) - EAR.sink + ear.reach * arch;
    const slope: number = ear.reach * Math.PI * Math.cos(share * Math.PI);
    const [outward, rise]: Triple = unit([ear.high - ear.low, -slope, 0]);
    for (let side: number = 0; side <= EAR.sides; side += 1) {
      const angle: number = (side % EAR.sides) / EAR.sides * Math.PI * 2;
      const over: number = Math.cos(angle);
      const aside: number = Math.sin(angle);
      const normal: Triple = [out[0] * outward * over + across[0] * aside, rise * over, out[2] * outward * over + across[2] * aside];
      parts.positions.push(out[0] * away + normal[0] * ear.radius, y + normal[1] * ear.radius, out[2] * away + normal[2] * ear.radius);
      parts.normals.push(...normal);
    }
  }
  for (let step: number = 0; step < EAR.steps; step += 1) {
    for (let side: number = 0; side < EAR.sides; side += 1) {
      const a: number = first + step * row + side;
      parts.indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
}

export function clayJar(plan: JarPlan): JarMesh {
  const parts: JarParts = { positions: [], normals: [], indices: [] };
  for (const strip of plan.strips) turn(plan, strip, parts);
  for (const ear of plan.ears) bend(plan, ear, parts);
  return { positions: new Float32Array(parts.positions), normals: new Float32Array(parts.normals), indices: new Uint16Array(parts.indices) };
}

function profile(...pairs: readonly (readonly [number, number])[]): readonly ProfilePoint[] {
  return pairs.map(([radius, y]: readonly [number, number]): ProfilePoint => ({ radius, y }));
}

export const TALL_JAR: JarPlan = {
  sides: 20,
  wobble: 0.012,
  thumbs: { at: 0.52, band: 0.035, count: 11, depth: 0.014 },
  ears: [],
  strips: [
    profile([0.128, 0], [0.142, 0.02], [0.17, 0.09], [0.222, 0.2], [0.258, 0.31], [0.268, 0.4], [0.254, 0.485], [0.242, 0.505], [0.244, 0.52], [0.226, 0.535], [0.178, 0.585], [0.132, 0.62], [0.118, 0.645], [0.122, 0.668], [0.158, 0.69], [0.162, 0.704], [0.15, 0.712]),
    profile([0.146, 0.702], [0.149, 0.722], [0.128, 0.738], [0.07, 0.756], [0.034, 0.762], [0.03, 0.772], [0.046, 0.786], [0.04, 0.802], [0, 0.81]),
  ],
};

export const SQUAT_JAR: JarPlan = {
  sides: 20,
  wobble: 0.014,
  thumbs: { at: 0.4, band: 0.03, count: 13, depth: 0.012 },
  ears: [
    { angle: 0.6, low: 0.36, high: 0.5, reach: 0.062, radius: 0.019 },
    { angle: 0.6 + Math.PI, low: 0.36, high: 0.5, reach: 0.062, radius: 0.019 },
  ],
  strips: [
    profile([0.15, 0], [0.17, 0.018], [0.222, 0.09], [0.262, 0.18], [0.272, 0.26], [0.258, 0.34], [0.238, 0.385], [0.24, 0.402], [0.222, 0.42], [0.186, 0.47], [0.168, 0.505], [0.172, 0.525], [0.204, 0.548], [0.208, 0.562], [0.194, 0.57]),
    profile([0.19, 0.56], [0.193, 0.58], [0.166, 0.606], [0.1, 0.634], [0.044, 0.644], [0.036, 0.656], [0.054, 0.672], [0.048, 0.69], [0, 0.7]),
  ],
};

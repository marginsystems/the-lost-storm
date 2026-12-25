import { MathUtils, type Vector3 } from 'three';

const SKIRT = {
  seat: 0.965,
  hem: 0.78,
  thigh: 0.55,
  between: 0.064,
  hinge: 1.78,
  onset: 0.22,
  hip: 0.847,
  centre: -0.01,
  maximumPull: 1.15,
  ease: 1.72,
  front: [-0.035, 0.08],
  seamDepth: 0.095,
  edge: [0.074, 0.166],
  fold: { depth: 0.098, slope: 0.125, taper: 1.3, rise: 0.4, swing: 0.48 },
  rise: 0.105,
  flare: 0.058,
  reach: 0.49,
  wrap: { length: 0.18, width: 0.098, tuck: 0.036, release: 0.026 },
} as const;

export function mageSkirtPull(y: number): number {
  return SKIRT.thigh * MathUtils.clamp((SKIRT.seat - y) / (SKIRT.seat - SKIRT.hem), 0, SKIRT.maximumPull);
}

export function mageSkirtLeft(x: number): number {
  return MathUtils.smoothstep(x, -SKIRT.between, SKIRT.between);
}

export function mageSkirtFlex(radians: number): number {
  return MathUtils.clamp((radians - SKIRT.onset) / (SKIRT.hinge - SKIRT.onset), 0, 1) ** SKIRT.ease;
}

export function mageSkirtLift(x: number, y: number, z: number, side: 1 | -1, target: Vector3): Vector3 {
  const leg: number = mageSkirtLeft(x * side);
  const front: number = MathUtils.smoothstep(z, ...SKIRT.front);
  const share: number = leg * front;
  if (y >= SKIRT.seat || share === 0) return target.set(0, 0, 0);
  const pull: number = mageSkirtPull(y);
  const a: number = 1 - pull * (1 - Math.cos(SKIRT.hinge));
  const b: number = pull * Math.sin(SKIRT.hinge);
  const inverse: number = 1 / (a * a + b * b);
  const drop: number = SKIRT.seat - y;
  const seam: number = MathUtils.smoothstep(drop, 0, SKIRT.seamDepth);
  const outside: number = MathUtils.smoothstep(Math.abs(x), ...SKIRT.edge);
  const fold: number = z - (SKIRT.fold.depth + drop * SKIRT.fold.slope - x * x * SKIRT.fold.taper);
  const rise: number = SKIRT.seat - SKIRT.hip + drop * SKIRT.rise + seam * (fold * SKIRT.fold.rise - outside * SKIRT.flare);
  const reach: number = z - SKIRT.centre + drop * SKIRT.reach - seam * fold * SKIRT.fold.swing;
  const lift: number = (a * rise - b * reach) * inverse + SKIRT.hip - y;
  const swing: number = (b * rise + a * reach) * inverse + SKIRT.centre - z;
  const wrap: number = MathUtils.smoothstep(drop, 0, SKIRT.wrap.length) * (1 - MathUtils.smoothstep(Math.abs(x), 0, SKIRT.wrap.width)) * MathUtils.smoothstep(x * side, -SKIRT.between, 0) * front;
  return target.set(-side * SKIRT.wrap.tuck * wrap + side * SKIRT.wrap.release * share * (1 - front) * pull, share * lift, share * swing);
}

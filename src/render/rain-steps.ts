import { Vector4 } from 'three';
import type { ZoneDef } from '../../sim/content/types.ts';
import { surfaceAt } from '../../sim/world/ground-surface.ts';
import { liftAt } from './terrain-lift.ts';

export const WATER_SHEETS: ReadonlySet<string> = new Set(['sluice_water', 'poison_swamp', 'shallow_water', 'cave_water']);

export const PUDDLES = {
  wetFrom: 0.3,
  wetFull: 0.62,
  threshold: 0.81,
  fill: 0.325,
  edge: 0.035,
  bank: 0.07,
  deep: 0.045,
  sheet: 1,
  bed: 0.08,
  rise: 0.24,
  lobes: [
    { x: 17, z: 53, scale: 0.28, weight: 0.56 },
    { x: 37, z: 5, scale: 0.66, weight: 0.31 },
    { x: 7, z: 29, scale: 2.35, weight: 0.13 },
  ],
  hashX: 1597334677,
  hashZ: 3812015801,
  scramble: 2246822519,
  mask: 65535,
} as const;

export const WAKE = {
  pairs: 7,
  apart: 0.075,
  delay: 0.032,
  heel: 0.74,
  step: 1,
  heavy: 1.35,
  impact: 1.85,
  life: 1.42,
  ease: 0.065,
  speed: 1.36,
  carry: 2.65,
  shift: 0.075,
  envelope: 5.2,
  frequency: 24,
  least: 0.04,
  tilt: 0.21,
  fadeFrom: 1.1,
  fadeTo: 2.9,
} as const;

function rainHash(x: number, z: number): number {
  const seed: number = Math.imul(x, PUDDLES.hashX) ^ Math.imul(z, PUDDLES.hashZ);
  const mixed: number = Math.imul(seed ^ (seed >>> 16), PUDDLES.scramble);
  return ((mixed ^ (mixed >>> 13)) & PUDDLES.mask) / PUDDLES.mask;
}

function cubic(t: number): number {
  return t * t * (3 - 2 * t);
}

function hollow(x: number, z: number): number {
  const left: number = Math.floor(x);
  const bottom: number = Math.floor(z);
  const u: number = cubic(x - left);
  const v: number = cubic(z - bottom);
  const across = (row: number): number => rainHash(left, row) * (1 - u) + rainHash(left + 1, row) * u;
  return across(bottom) * (1 - v) + across(bottom + 1) * v;
}

export function puddleDepth(x: number, z: number, wet: number): number {
  let depth: number = wet * PUDDLES.fill - PUDDLES.threshold;
  for (const band of PUDDLES.lobes) depth += band.weight * hollow(x * band.scale + band.x, z * band.scale + band.z);
  return depth;
}

export const RAIN_STEPS: readonly Vector4[] = Array.from({ length: WAKE.pairs * 2 }, (): Vector4 => new Vector4(0, 0, 0, 0));

let cursor: number = 0;
let revision: number = 0;
const waves: readonly Vector4[] = RAIN_STEPS.map((): Vector4 => new Vector4(0, 0, 0, 0));
let packedRevision: number = -1;
let packedTime: number = 0;

export function rainWaves(time: number): readonly Vector4[] {
  if (packedRevision === revision && time === packedTime) return waves;
  let count: number = 0;
  const end: number = rainStepCount(time);
  for (let i: number = 0; i < end; i += 1) {
    const foot: Vector4 | undefined = RAIN_STEPS[i];
    const heel: Vector4 | undefined = RAIN_STEPS[i - i % 2];
    if (foot === undefined || heel === undefined || foot.w <= 0) continue;
    const age: number = Math.fround(Math.fround(time) - Math.fround(foot.z));
    if (age <= 0 || age >= Math.fround(WAKE.life)) continue;
    const travel: number = age * WAKE.carry;
    const speed: number = WAKE.speed + WAKE.shift * (foot.w - i % 2);
    const life: number = 1 - age / WAKE.life;
    const energy: number = foot.w * cubic(Math.min(1, age / WAKE.ease)) * life * life;
    waves[count]?.set(foot.x + (foot.x - heel.x) * travel, foot.y + (foot.y - heel.y) * travel, speed * age, energy);
    count += 1;
  }
  waves[count]?.set(0, 0, 0, 0);
  packedRevision = revision;
  packedTime = time;
  return waves;
}

export function rainStepCount(time: number): number {
  const now: number = Math.fround(time);
  for (let i: number = RAIN_STEPS.length - 1; i >= 0; i -= 1) {
    const step: Vector4 | undefined = RAIN_STEPS[i];
    if (step !== undefined && step.w > 0 && Math.fround(now - Math.fround(step.z)) < Math.fround(WAKE.life)) return i + 1;
  }
  return 0;
}

export function clearRainSteps(): void {
  revision += 1;
  cursor = 0;
  for (const step of RAIN_STEPS) step.set(0, 0, 0, 0);
}

export function pressRain(x: number, z: number, dirX: number, dirZ: number, time: number, strength: number): void {
  revision += 1;
  const length: number = Math.hypot(dirX, dirZ);
  const dx: number = length > 0 ? dirX / length * WAKE.apart : 0;
  const dz: number = length > 0 ? dirZ / length * WAKE.apart : WAKE.apart;
  RAIN_STEPS[cursor]?.set(x - dx, z - dz, time, strength);
  RAIN_STEPS[cursor + 1]?.set(x + dx, z + dz, time + WAKE.delay, strength * WAKE.heel);
  cursor = (cursor + 2) % RAIN_STEPS.length;
}

export function waterAt(zone: ZoneDef, x: number, z: number): number | null {
  const wet: number = zone.weather.wet;
  if (wet <= PUDDLES.wetFrom || zone.kind === 'void' || Math.abs(liftAt(zone, x, z)) >= PUDDLES.bed) return null;
  const surface: string | null = surfaceAt(zone, x, z);
  if (surface === null) return null;
  return WATER_SHEETS.has(surface) ? PUDDLES.sheet : puddleDepth(x, z, wet);
}

export function disturbWater(zone: ZoneDef, x: number, z: number, dirX: number, dirZ: number, time: number, strength: number): boolean {
  const depth: number | null = waterAt(zone, x, z);
  if (depth === null) return false;
  if (depth >= -PUDDLES.edge || zone.terrain !== null) pressRain(x, z, dirX, dirZ, time, strength);
  return depth === PUDDLES.sheet || (zone.weather.wet >= PUDDLES.wetFull && depth > PUDDLES.deep);
}

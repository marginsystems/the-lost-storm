import type { DataTexture } from 'three';
import { SHORE_GROUND_LOOK } from './shore-ground-shader.ts';

export const SHORE_POOLS = {
  wide: 0.55,
  mid: 0.45,
  stone: 0.42,
  lift: 0.08,
  bank: 0.035,
} as const;

export function shoreNoiseAt(noise: DataTexture, u: number, v: number, channel: number): number {
  const { data, width, height } = noise.image;
  if (data === null) return 0.5;
  const x: number = ((Math.floor(u * width) % width) + width) % width;
  const y: number = ((Math.floor(v * height) % height) + height) % height;
  return (data[(y * width + x) * 4 + channel] ?? 127) / 255;
}

export function poolLevel(noise: DataTexture, x: number, z: number): number {
  const { wide, mid, midShift, turnCos, turnSin } = SHORE_GROUND_LOOK.noise;
  const broad: number = shoreNoiseAt(noise, x * wide, z * wide, 0);
  const near: number = shoreNoiseAt(noise, (x * turnCos - z * turnSin) * mid + midShift, (x * turnSin + z * turnCos) * mid + midShift, 0);
  const hollow: number = broad * SHORE_POOLS.wide + near * SHORE_POOLS.mid;
  return 1 - hollow - SHORE_GROUND_LOOK.pool.from - SHORE_POOLS.stone * SHORE_GROUND_LOOK.pool.stone + SHORE_POOLS.lift;
}

export function inPool(noise: DataTexture, x: number, z: number): boolean {
  return poolLevel(noise, x, z) > -SHORE_POOLS.bank;
}

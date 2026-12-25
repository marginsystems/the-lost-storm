import { Color } from 'three';
import type { Mote } from './hit-matter.ts';
import type { BurstOptions, ParticleSystem, Range } from './particles.ts';
import { burstCount } from './particles.ts';

export const SPARK_SPRAY = {
  largest: 0.6,
  slowest: 2.4,
  thin: 0.07,
  thinnest: 0.01,
  thickest: 0.02,
  slender: 0.18,
  stretch: 0.034,
  glow: 1.8,
  hotShare: 0.3,
  hotMix: 0.36,
  brief: 0.68,
} as const;

const HOT: Color = new Color(0xffffff);

export function hotSpark(color: Color): number {
  return color.clone().lerp(HOT, SPARK_SPRAY.hotMix).getHex();
}

export type Scatter = (x: number, z: number, motes: readonly Mote[]) => void;

export type Spray = (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;

const PLAIN_SPRAY = { speed: { min: 2, max: 7 }, lift: { min: 1, max: 5 }, life: { min: 0.25, max: 0.6 }, size: { min: 0.25, max: 0.6 }, gravity: 14, drag: 2.2, dirX: 0, dirZ: 1, spread: Math.PI * 2, jitter: 0.3 } as const;

export function sprayInto(system: ParticleSystem): Spray {
  return (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>): void => system.burst({ x, y, z, count, color, ...PLAIN_SPRAY, ...overrides });
}

export function isSpark(burst: BurstOptions): boolean {
  return burst.size.max <= SPARK_SPRAY.largest && Math.hypot(burst.speed.max, burst.lift.max) >= SPARK_SPRAY.slowest;
}

function pick(range: Range, random: () => number): number {
  return range.min + (range.max - range.min) * random();
}

export function sparkWidth(size: number, pace: number): number {
  const wide: number = Math.min(SPARK_SPRAY.thickest, size * SPARK_SPRAY.thin, pace * SPARK_SPRAY.stretch * SPARK_SPRAY.slender);
  return Math.max(SPARK_SPRAY.thinnest, wide);
}

export function sparkMotes(burst: BurstOptions, density: number, random: () => number): Mote[] {
  const heading: number = Math.atan2(burst.dirX, burst.dirZ);
  const plain: number = burst.color.getHex();
  const hot: number = hotSpark(burst.color);
  return Array.from({ length: burstCount(burst.count, density, random()) }, (): Mote => {
    const angle: number = heading + (random() - 0.5) * burst.spread;
    const speed: number = pick(burst.speed, random);
    const rise: number = pick(burst.lift, random);
    return {
      kind: 'streak',
      x: burst.x + (random() - 0.5) * burst.jitter,
      y: burst.y + (random() - 0.5) * burst.jitter,
      z: burst.z + (random() - 0.5) * burst.jitter,
      vx: Math.sin(angle) * speed,
      vy: rise,
      vz: Math.cos(angle) * speed,
      life: pick(burst.life, random) * SPARK_SPRAY.brief,
      size: sparkWidth(pick(burst.size, random), Math.hypot(speed, rise)),
      stretch: SPARK_SPRAY.stretch,
      gravity: burst.gravity,
      drag: burst.drag,
      color: random() < SPARK_SPRAY.hotShare ? hot : plain,
      glow: SPARK_SPRAY.glow,
      cover: 0,
    };
  });
}

export function sparking(particles: ParticleSystem, scatter: Scatter, density: () => number, random: () => number = Math.random): ParticleSystem {
  return {
    ...particles,
    burst(burst: BurstOptions): void {
      if (!isSpark(burst)) {
        particles.burst(burst);
        return;
      }
      const motes: readonly Mote[] = sparkMotes(burst, density(), random);
      if (motes.length > 0) scatter(burst.x, burst.z, motes);
    },
  };
}

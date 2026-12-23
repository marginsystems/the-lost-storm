import { DUST } from './effects-palette.ts';
import type { ParticleSystem } from './particles.ts';
import { dustHeadings } from './punch.ts';

export const FALL_DUST = {
  puffs: 14,
  ring: 0.35,
  height: 0.12,
  spread: 0.5,
  jitter: 0.5,
  drag: 4.2,
  gravity: 0.5,
  speed: { min: 1.1, max: 2.6 },
  lift: { min: 0.15, max: 0.9 },
  life: { min: 0.35, max: 0.75 },
  size: { min: 0.55, max: 1.25 },
} as const;

export interface Landing {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly size: number;
}

export function raiseFallDust(particles: ParticleSystem, landing: Landing): void {
  const { size } = landing;
  for (const heading of dustHeadings(FALL_DUST.puffs, landing.heading)) {
    particles.burst({
      x: landing.x + heading.x * FALL_DUST.ring * size,
      y: FALL_DUST.height,
      z: landing.z + heading.z * FALL_DUST.ring * size,
      count: 1,
      color: DUST,
      speed: { min: FALL_DUST.speed.min * size, max: FALL_DUST.speed.max * size },
      lift: FALL_DUST.lift,
      life: FALL_DUST.life,
      size: { min: FALL_DUST.size.min * size, max: FALL_DUST.size.max * size },
      gravity: FALL_DUST.gravity,
      drag: FALL_DUST.drag,
      dirX: heading.x,
      dirZ: heading.z,
      spread: FALL_DUST.spread,
      jitter: FALL_DUST.jitter,
    });
  }
}

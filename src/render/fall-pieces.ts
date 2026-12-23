import type { Mote, Shed, Source } from './hit-matter.ts';
import { HIT_LOOKS, shed } from './hit-matter.ts';
import type { Matter } from './struck-matter.ts';

export const FALL_PIECES = {
  height: 1,
  share: 0.8,
  weight: 0.6,
  wisps: 7,
  wispNear: 0.45,
  wispFar: 0.8,
  wispLow: 0.2,
  wispHigh: 0.9,
  wispRiseMin: 2.2,
  wispRiseMax: 4.4,
  wispLifeMin: 0.3,
  wispLifeMax: 0.55,
  wispSizeMin: 0.016,
  wispSizeMax: 0.032,
  wispStretch: 0.09,
  wispGravity: -0.8,
  wispDrag: 1.4,
  wispGlow: 1.7,
} as const;

export interface FallenBody {
  readonly x: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly material: Matter;
  readonly big: number;
}

function between(from: number, to: number, random: () => number): number {
  return from + (to - from) * random();
}

export function isMatter(look: Shed): boolean {
  return look.cover > 0;
}

export function fallPieces(body: FallenBody, density: number, random: () => number): Mote[] {
  const from: Source = { x: body.x, y: FALL_PIECES.height, z: body.z, dirX: body.dirX, dirZ: body.dirZ, weight: FALL_PIECES.weight + (1 - FALL_PIECES.weight) * body.big, crit: body.big > 0 };
  const share: number = density * FALL_PIECES.share * (1 + body.big);
  return HIT_LOOKS[body.material].filter((look: Shed): boolean => body.material === 'storm' || isMatter(look)).flatMap((look: Shed): Mote[] => shed(look, from, share, random));
}

export function fallWisps(x: number, z: number, tint: number, density: number, random: () => number): Mote[] {
  const count: number = Math.max(1, Math.round(FALL_PIECES.wisps * density));
  return Array.from({ length: count }, (_: unknown, index: number): Mote => {
    const angle: number = ((index + random()) / count) * Math.PI * 2;
    const out: number = between(FALL_PIECES.wispNear, FALL_PIECES.wispFar, random);
    return {
      kind: 'streak',
      x: x + Math.sin(angle) * out,
      y: between(FALL_PIECES.wispLow, FALL_PIECES.wispHigh, random),
      z: z + Math.cos(angle) * out,
      vx: 0,
      vy: between(FALL_PIECES.wispRiseMin, FALL_PIECES.wispRiseMax, random),
      vz: 0,
      life: between(FALL_PIECES.wispLifeMin, FALL_PIECES.wispLifeMax, random),
      size: between(FALL_PIECES.wispSizeMin, FALL_PIECES.wispSizeMax, random),
      stretch: FALL_PIECES.wispStretch,
      gravity: FALL_PIECES.wispGravity,
      drag: FALL_PIECES.wispDrag,
      color: tint,
      glow: FALL_PIECES.wispGlow,
      cover: 0,
    };
  });
}

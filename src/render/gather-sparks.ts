import type { Color } from 'three';
import { MathUtils } from 'three';
import type { Mote } from './hit-matter.ts';
import type { Range } from './particles.ts';
import { burstCount } from './particles.ts';
import { hotSpark, SPARK_SPRAY, sparkWidth } from './spark-spray.ts';

export const GATHER_SPARKS = {
  uneven: 0.6,
  earliest: 0.85,
  drag: 0.5,
  stretch: 0.026,
  glow: 1.3,
} as const;

export interface GatherRing {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly count: number;
  readonly from: number;
  readonly to: number;
  readonly above: Range;
  readonly size: Range;
}

function paceFor(way: number, life: number): number {
  return (way * GATHER_SPARKS.drag) / (1 - Math.exp(-GATHER_SPARKS.drag * life));
}

export function gatherSparks(ring: GatherRing, color: Color, duration: number, density: number, random: () => number): Mote[] {
  if (duration <= 0) return [];
  const count: number = burstCount(ring.count, density, 0.5);
  const plain: number = color.getHex();
  const hot: number = hotSpark(color);
  return Array.from({ length: count }, (_: unknown, index: number): Mote => {
    const angle: number = ((index + random() * GATHER_SPARKS.uneven) / count) * Math.PI * 2;
    const life: number = duration * MathUtils.lerp(GATHER_SPARKS.earliest, 1, random());
    const above: number = MathUtils.lerp(ring.above.min, ring.above.max, random());
    const inward: number = paceFor(ring.from - ring.to, life);
    const down: number = paceFor(above, life);
    return {
      kind: 'streak',
      x: ring.x + Math.sin(angle) * ring.from,
      y: ring.y + above,
      z: ring.z + Math.cos(angle) * ring.from,
      vx: -Math.sin(angle) * inward,
      vy: -down,
      vz: -Math.cos(angle) * inward,
      life,
      size: sparkWidth(MathUtils.lerp(ring.size.min, ring.size.max, random()), Math.hypot(inward, down)),
      stretch: GATHER_SPARKS.stretch,
      gravity: 0,
      drag: GATHER_SPARKS.drag,
      color: random() < SPARK_SPRAY.hotShare ? hot : plain,
      glow: GATHER_SPARKS.glow,
      cover: 0,
    };
  });
}

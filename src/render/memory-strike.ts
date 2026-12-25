import { Color } from 'three';
import type { VfxImpact, VfxLightning } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { EffectKit } from './effect-kit.ts';

export const MEMORY_STRIKE = {
  tint: 0.22,
  reach: 1.1,
  roots: 6,
  light: 1,
  scorch: 0.45,
} as const;

const STORM_WHITE: Color = new Color(0xc3d3ff);
const BOLT: VfxLightning = { forks: 3, glow: 0.8, afterglow: 0.42, jitter: 1.3, width: 1.8, core: 0.9 };
const ROOT: VfxLightning = { forks: 2, glow: 0.6, afterglow: 0.42, jitter: 1, width: 1.1, core: 0.8 };
const GROUND: VfxImpact = { sparks: 26, flash: 0.9 };

export const ROAD_STRIKE = {
  radius: 2.4,
  tint: '#ffe2a8',
} as const;

export interface MemoryStrikeDeps {
  readonly kit: Pick<EffectKit, 'skyStrike' | 'crawl'>;
  readonly char: (x: number, z: number, radius: number) => void;
}

export function strikeMemory(deps: MemoryStrikeDeps, at: ReadonlyVec2, radius: number, tint: string): void {
  const color: Color = STORM_WHITE.clone().lerp(new Color(tint), MEMORY_STRIKE.tint);
  const reach: number = radius * MEMORY_STRIKE.reach;
  deps.char(at.x, at.z, radius * MEMORY_STRIKE.scorch);
  deps.kit.skyStrike(at.x, at.z, color, BOLT, reach, GROUND, MEMORY_STRIKE.light, 0);
  deps.kit.crawl(at.x, at.z, color, ROOT, reach, MEMORY_STRIKE.roots, 0);
}

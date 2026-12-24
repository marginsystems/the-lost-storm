import type { Color } from 'three';
import type { MinionState } from '../../sim/world/minion-types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import type { BurstOptions } from './particles.ts';

export const MINION_BURSTS = { riseCount: 26, riseHeight: 0.1, fadeCount: 18, fadeHeight: 0.9 } as const;

const RISE: Partial<BurstOptions> = { speed: { min: 0.4, max: 1.8 }, lift: { min: 2.5, max: 6 }, life: { min: 0.45, max: 0.9 }, size: { min: 0.18, max: 0.42 }, gravity: 1.2, drag: 1.1, jitter: 0.7 };
const FADE: Partial<BurstOptions> = { speed: { min: 0.1, max: 0.6 }, lift: { min: 2.2, max: 4.4 }, life: { min: 0.5, max: 0.95 }, size: { min: 0.2, max: 0.5 }, gravity: -0.8, drag: 1.4, jitter: 1.1 };

export type Spray = (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;

export function minionBurst(world: World, event: WorldEvent, spray: Spray, colorOf: (hex: string) => Color): void {
  if (event.type !== 'minion_rise' && event.type !== 'minion_fade') return;
  const minion: MinionState | undefined = world.minions.find((candidate: MinionState): boolean => candidate.id === event.minionId);
  if (minion === undefined) return;
  const color: Color = colorOf(minion.def.look.color);
  if (event.type === 'minion_rise') spray(event.pos.x, MINION_BURSTS.riseHeight, event.pos.z, color, MINION_BURSTS.riseCount, RISE);
  else spray(event.pos.x, MINION_BURSTS.fadeHeight, event.pos.z, color, MINION_BURSTS.fadeCount, FADE);
}

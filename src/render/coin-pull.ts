import type { WorldEvent } from '../../sim/world/types.ts';

export const COIN_PULL = {
  stagger: 0.014,
  most: 0.16,
  flight: 0.3,
  lift: 0.85,
  ease: 0.4,
  aim: 1.05,
  shrinkFrom: 0.62,
  smallest: 0.3,
  turns: 1.5,
  arrived: 0.9999,
} as const;

const ARCH_PEAK: number = 4;

export interface PullPose {
  readonly share: number;
  readonly lift: number;
  readonly size: number;
  readonly turn: number;
}

export function takenBy(hero: number, happened: readonly WorldEvent[]): ReadonlySet<number> {
  return new Set<number>(happened.flatMap((event: WorldEvent): number[] => (event.type === 'pickup' && event.hero === hero ? [event.ground.id] : [])));
}

export function pullStart(index: number, landsIn: number): number {
  return Math.max(landsIn, Math.min(COIN_PULL.most, index * COIN_PULL.stagger));
}

export function pullPose(age: number, start: number): PullPose {
  const t: number = Math.min(1, Math.max(0, (age - start) / COIN_PULL.flight));
  const share: number = t * t * (1 + COIN_PULL.ease * (1 - t));
  const late: number = Math.max(0, (t - COIN_PULL.shrinkFrom) / (1 - COIN_PULL.shrinkFrom));
  return { share, lift: ARCH_PEAK * COIN_PULL.lift * t * (1 - t), size: t >= COIN_PULL.arrived ? 0 : 1 - (1 - COIN_PULL.smallest) * late * late, turn: t * COIN_PULL.turns * Math.PI * 2 };
}

export function pullTime(starts: readonly number[]): number {
  return Math.max(0, ...starts) + COIN_PULL.flight;
}

import type { HeroGate } from './hero-hold.ts';

export interface HeroLooks {
  readonly faded: () => Promise<void>;
  readonly solid: () => Promise<void>;
}

export interface HeroPrep {
  readonly running: boolean;
  ready(looks: HeroLooks | null): Promise<void>;
}

export function createHeroPrep(gate: HeroGate, bounded: (work: Promise<void>) => Promise<unknown>): HeroPrep {
  let latest: Promise<void> | null = null;
  let current: number = 0;
  const prepare = async (looks: HeroLooks, turn: number): Promise<void> => {
    if (gate.hold !== 'cover') {
      await looks.faded();
      if (current !== turn) return;
    }
    await looks.solid();
  };
  const run = async (looks: HeroLooks, turn: number): Promise<void> => {
    await bounded(prepare(looks, turn));
    if (current === turn) latest = null;
    gate.settle(turn);
  };
  return {
    get running(): boolean {
      return latest !== null;
    },
    ready(looks: HeroLooks | null): Promise<void> {
      const turn: number | null = gate.take();
      if (turn === null) return latest ?? Promise.resolve();
      current = turn;
      if (looks === null) {
        latest = null;
        gate.settle(turn);
        return Promise.resolve();
      }
      const started: Promise<void> = run(looks, turn);
      latest = started;
      return started;
    },
  };
}

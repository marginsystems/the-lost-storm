import type { Veil } from '../transition.ts';

export interface WatchedVeil extends Veil {
  readonly closed: boolean;
}

export function watchVeil(veil: Veil): WatchedVeil {
  let closed: boolean = false;
  let turn: number = 0;
  return {
    get closed(): boolean {
      return closed;
    },
    progress: veil.progress,
    async cover(colour: string | null): Promise<void> {
      turn += 1;
      const mine: number = turn;
      await veil.cover(colour);
      if (mine === turn) closed = true;
    },
    async lift(): Promise<void> {
      turn += 1;
      closed = false;
      await veil.lift();
    },
  };
}

import type { ZoneDef } from '../sim/content/types.ts';
import type { Timers } from './backend/backend.ts';

export const AREAS_AHEAD = { lookMs: 1000 } as const;

export interface AreaWay {
  readonly from: string;
  readonly to: string;
}

export interface AreasAheadDeps {
  readonly here: () => ZoneDef;
  readonly next: () => ZoneDef | null;
  readonly prepare: () => Promise<void>;
  readonly timers: Timers;
  readonly warn: (text: string) => void;
}

export function followAreas({ here, next, prepare, timers, warn }: AreasAheadDeps): void {
  const wayNow = (): AreaWay | null => {
    const to: ZoneDef | null = next();
    return to === null ? null : { from: here().id, to: to.id };
  };
  let done: AreaWay | null = wayNow();
  const look = async (): Promise<void> => {
    const way: AreaWay | null = wayNow();
    const known: boolean = way !== null && done !== null && way.from === done.from && way.to === done.to;
    done = way;
    if (way !== null && !known) {
      try {
        await prepare();
      } catch (error: unknown) {
        warn(`Preparing ${way.to} ahead failed: ${String(error)}`);
      }
    }
    lookLater();
  };
  const lookLater = (): void => void timers.after(AREAS_AHEAD.lookMs, (): void => void look());
  lookLater();
}

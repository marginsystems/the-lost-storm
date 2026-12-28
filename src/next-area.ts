import type { ZoneDef } from '../sim/content/types.ts';
import type { FramePacer } from './render/paced-work.ts';
import { heldWhile, PACED_WORK } from './render/paced-work.ts';
import type { RaisedView, RaisePace } from './render/zone-view-types.ts';

export const NEXT_AREA = { coveredBudgetMs: 24 } as const;

export interface NextAreaDeps {
  readonly here: () => ZoneDef;
  readonly next: () => ZoneDef | null;
  readonly active?: () => boolean;
  readonly fetch: (zone: ZoneDef, live: () => boolean) => Promise<void>;
  readonly raise: (zone: ZoneDef, pace: RaisePace) => Promise<RaisedView>;
  readonly pacer: FramePacer;
  readonly warn: (text: string) => void;
}

export interface NextArea {
  begin(held: () => boolean): Promise<RaisedView | null>;
  files(): Promise<boolean>;
  take(): Promise<RaisedView | null>;
}

interface Asked {
  readonly zone: ZoneDef;
  readonly stopWaiting: () => void;
  files: Promise<boolean>;
  raised: Promise<RaisedView | null>;
  wanted: boolean;
  left: boolean;
}

function nobodyWaits(): void {}

export function createNextArea({ here, next, active, fetch, raise, pacer, warn }: NextAreaDeps): NextArea {
  let asked: Asked | null = null;
  const raiseFor = async (mine: Asked, ready: Promise<unknown>, held: () => boolean): Promise<RaisedView | null> => {
    const pace: RaisePace = {
      pacer: heldWhile(pacer, (): boolean => !mine.wanted && !mine.left && held()),
      budget: (): number => (mine.wanted ? NEXT_AREA.coveredBudgetMs : PACED_WORK.frameBudgetMs),
    };
    try {
      await ready;
      return mine.left || (!mine.wanted && active?.() === false) ? null : await raise(mine.zone, pace);
    } catch (error: unknown) {
      warn(`Raising ${mine.zone.id} ahead failed: ${String(error)}`);
      return null;
    }
  };
  const ask = (zone: ZoneDef, held: () => boolean): Asked => {
    let stopWaiting: () => void = nobodyWaits;
    const waitedEnough: Promise<void> = new Promise<void>((resolve: () => void): void => {
      stopWaiting = resolve;
    });
    const mine: Asked = { zone, stopWaiting, files: Promise.resolve(false), raised: Promise.resolve(null), wanted: false, left: false };
    const live = (): boolean => !mine.wanted && !mine.left && active?.() !== false;
    mine.files = fetch(zone, live).then(live);
    mine.raised = raiseFor(mine, Promise.race([mine.files, waitedEnough]), held);
    return mine;
  };
  const drop = (old: Asked): void => {
    old.left = true;
    old.stopWaiting();
    void old.raised.then((raised: RaisedView | null): void => raised?.drop());
  };
  return {
    async begin(held: () => boolean): Promise<RaisedView | null> {
      if (active?.() === false) return null;
      const zone: ZoneDef | null = next();
      if (zone === null) return null;
      if (asked !== null && asked.zone !== zone) {
        drop(asked);
        asked = null;
      }
      asked ??= ask(zone, held);
      const mine: Asked = asked;
      const raised: RaisedView | null = await mine.raised;
      if (raised === null && asked === mine) asked = null;
      await raised?.ready;
      return asked === mine ? raised : null;
    },
    files(): Promise<boolean> {
      return asked === null ? Promise.resolve(false) : asked.files.catch((): boolean => false);
    },
    take(): Promise<RaisedView | null> {
      const mine: Asked | null = asked;
      asked = null;
      if (mine === null) return Promise.resolve(null);
      if (mine.zone !== here()) {
        if (mine.zone === next()) asked = mine;
        else drop(mine);
        return Promise.resolve(null);
      }
      mine.wanted = true;
      mine.stopWaiting();
      return mine.raised;
    },
  };
}

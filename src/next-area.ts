import type { ZoneDef } from '../sim/content/types.ts';
import type { FramePacer } from './render/paced-work.ts';
import { heldWhile, PACED_WORK } from './render/paced-work.ts';
import type { RaisedView, RaisePace } from './render/zone-view-types.ts';

export const NEXT_AREA = { coveredBudgetMs: 24 } as const;

export interface NextAreaDeps {
  readonly here: () => ZoneDef;
  readonly next: () => ZoneDef | null;
  readonly fetch: (zone: ZoneDef, live: () => boolean) => Promise<void>;
  readonly raise: (zone: ZoneDef, pace: RaisePace) => Promise<RaisedView>;
  readonly pacer: FramePacer;
  readonly warn: (text: string) => void;
}

export interface NextArea {
  begin(held: () => boolean): Promise<RaisedView | null>;
  take(): Promise<RaisedView | null>;
}

interface Asked {
  readonly zone: ZoneDef;
  raised: Promise<RaisedView | null>;
  wanted: boolean;
  left: boolean;
}

export function createNextArea({ here, next, fetch, raise, pacer, warn }: NextAreaDeps): NextArea {
  let asked: Asked | null = null;
  const raiseFor = async (mine: Asked, held: () => boolean): Promise<RaisedView | null> => {
    const pace: RaisePace = {
      pacer: heldWhile(pacer, (): boolean => !mine.wanted && held()),
      budget: (): number => (mine.wanted ? NEXT_AREA.coveredBudgetMs : PACED_WORK.frameBudgetMs),
    };
    try {
      await fetch(mine.zone, (): boolean => !mine.wanted && !mine.left);
      return mine.left ? null : await raise(mine.zone, pace);
    } catch (error: unknown) {
      warn(`Raising ${mine.zone.id} ahead failed: ${String(error)}`);
      return null;
    }
  };
  const ask = (zone: ZoneDef, held: () => boolean): Asked => {
    const mine: Asked = { zone, raised: Promise.resolve(null), wanted: false, left: false };
    mine.raised = raiseFor(mine, held);
    return mine;
  };
  const drop = (old: Asked): void => {
    old.left = true;
    void old.raised.then((raised: RaisedView | null): void => raised?.drop());
  };
  return {
    async begin(held: () => boolean): Promise<RaisedView | null> {
      const zone: ZoneDef | null = next();
      if (zone === null) return null;
      if (asked !== null && asked.zone !== zone) {
        drop(asked);
        asked = null;
      }
      asked ??= ask(zone, held);
      const mine: Asked = asked;
      const raised: RaisedView | null = await mine.raised;
      await raised?.ready;
      return asked === mine ? raised : null;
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
      return mine.raised;
    },
  };
}

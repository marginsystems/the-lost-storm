export interface AheadBody {
  readonly warm: () => Promise<void>;
  readonly dispose: () => void;
}

interface KeptBody {
  readonly id: string;
  readonly body: AheadBody;
}

export interface HeroAhead {
  readonly running: boolean;
  ready(id: string, make: () => AheadBody | null): Promise<void>;
  release(): void;
}

export function createHeroAhead(bounded: (work: Promise<void>) => Promise<unknown>): HeroAhead {
  let kept: KeptBody | null = null;
  let warming: string | null = null;
  let turn: number = 0;
  const keep = (next: KeptBody | null): void => {
    kept?.body.dispose();
    kept = next;
  };
  return {
    get running(): boolean {
      return warming !== null;
    },
    async ready(id: string, make: () => AheadBody | null): Promise<void> {
      if (kept?.id === id || warming === id) return;
      const body: AheadBody | null = make();
      if (body === null) return;
      turn += 1;
      const mine: number = turn;
      warming = id;
      const outcome: { failed: boolean } = { failed: false };
      await bounded(body.warm().catch((): void => {
        outcome.failed = true;
      }));
      if (mine === turn) {
        warming = null;
        if (!outcome.failed) {
          keep({ id, body });
          return;
        }
      }
      body.dispose();
    },
    release(): void {
      turn += 1;
      warming = null;
      keep(null);
    },
  };
}

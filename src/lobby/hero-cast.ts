import { stepSpring } from './lobby-orbit.ts';
import type { Spring } from './lobby-orbit.ts';

export const HERO_CAST = {
  spring: { freq: 2.4, damping: 1 },
  gone: 0.01,
  whole: 0.99,
  handover: 0.25,
  restSpeed: 0.6,
} as const;

export interface CastBody {
  prepare(): Promise<void>;
  enter(): void;
  leave(): void;
  show(amount: number, casts: boolean): void;
  dispose(): void;
}

interface CastEntry<B extends CastBody> {
  key: string;
  readonly body: B;
  readonly level: Spring;
  prepared: Promise<void>;
  ready: boolean;
  staged: boolean;
  used: number;
}

export interface HeroCast<B extends CastBody> {
  readonly lead: B | null;
  readonly wanted: B | null;
  readonly busy: boolean;
  readonly awaiting: boolean;
  readonly absence: number;
  staged(): readonly B[];
  has(key: string): boolean;
  want(key: string, make: () => B | null, visible: boolean): boolean;
  ahead(key: string, make: () => B | null): Promise<void>;
  rename(body: B, key: string): void;
  find(fits: (body: B) => boolean): B | null;
  settled(): Promise<void>;
  step(dt: number, still: boolean): number;
  release(): void;
}

export interface HeroCastParts<B extends CastBody> {
  readonly capacity: () => number;
  readonly leads: (body: B) => void;
  readonly failed: (error: unknown) => void;
}

export function shadowShare(levels: readonly number[]): number {
  const [first = 0, second = 0] = levels.toSorted((left: number, right: number): number => right - left);
  return Math.min(1, Math.max(0, first - second));
}

export function createHeroCast<B extends CastBody>(parts: HeroCastParts<B>): HeroCast<B> {
  const entries: Map<string, CastEntry<B>> = new Map<string, CastEntry<B>>();
  let lead: CastEntry<B> | null = null;
  let target: CastEntry<B> | null = null;
  let seenByPlayer: boolean = false;
  let turn: number = 0;

  const drop = (entry: CastEntry<B>): void => {
    if (entries.get(entry.key) === entry) entries.delete(entry.key);
    if (entry.ready) entry.body.dispose();
  };

  const makeRoom = (): void => {
    const spare: readonly CastEntry<B>[] = [...entries.values()].filter((entry: CastEntry<B>): boolean => entry.ready && !entry.staged && entry !== target).toSorted((left: CastEntry<B>, right: CastEntry<B>): number => left.used - right.used);
    for (const entry of spare.slice(0, Math.max(0, entries.size - parts.capacity()))) drop(entry);
  };

  const cue = (entry: CastEntry<B>): void => {
    const alone: boolean = ![...entries.values()].some((other: CastEntry<B>): boolean => other.staged);
    lead = entry;
    if (!entry.staged) {
      entry.staged = true;
      entry.level.x = alone && !seenByPlayer ? 1 : 0;
      entry.level.v = 0;
      entry.body.enter();
      entry.body.show(entry.level.x, true);
    }
    parts.leads(entry.body);
  };

  const prepare = async (entry: CastEntry<B>): Promise<void> => {
    const outcome: { error: unknown } = { error: null };
    await entry.body.prepare().catch((error: unknown): void => {
      outcome.error = error ?? new Error('The body could not be prepared');
    });
    entry.ready = true;
    const kept: boolean = entries.get(entry.key) === entry;
    if (outcome.error !== null || !kept) {
      if (target === entry) target = null;
      drop(entry);
      if (outcome.error !== null) parts.failed(outcome.error);
      return;
    }
    if (target === entry) cue(entry);
    makeRoom();
  };

  const start = (key: string, make: () => B | null): CastEntry<B> | null => {
    const body: B | null = make();
    if (body === null) return null;
    const entry: CastEntry<B> = { key, body, level: { x: 0, v: 0 }, prepared: Promise.resolve(), ready: false, staged: false, used: turn };
    entries.set(key, entry);
    entry.prepared = prepare(entry);
    return entry;
  };

  const stepEntry = (entry: CastEntry<B>, dt: number, still: boolean, leaving: number): void => {
    if (entry === lead && !still && leaving > HERO_CAST.handover) {
      stepSpring(entry.level, entry.level.x, HERO_CAST.spring.freq, HERO_CAST.spring.damping, dt);
      entry.level.x = Math.min(1, Math.max(0, entry.level.x));
      return;
    }
    const goal: number = entry === lead ? 1 : 0;
    if (still) {
      entry.level.x = goal;
      entry.level.v = 0;
    } else stepSpring(entry.level, goal, HERO_CAST.spring.freq, HERO_CAST.spring.damping, dt);
    const near: boolean = goal === 1 ? entry.level.x >= HERO_CAST.whole : entry.level.x <= HERO_CAST.gone;
    if (near && Math.abs(entry.level.v) <= HERO_CAST.restSpeed) {
      entry.level.x = goal;
      entry.level.v = 0;
    }
    entry.level.x = Math.min(1, Math.max(0, entry.level.x));
  };

  const onStage = (): CastEntry<B>[] => [...entries.values()].filter((entry: CastEntry<B>): boolean => entry.staged);

  return {
    get lead(): B | null {
      return lead?.body ?? null;
    },
    get wanted(): B | null {
      return target?.body ?? null;
    },
    get busy(): boolean {
      return target?.ready === false || onStage().some((entry: CastEntry<B>): boolean => entry.level.x !== 1);
    },
    get awaiting(): boolean {
      return lead !== null && target?.ready === false;
    },
    get absence(): number {
      return 1 - Math.max(0, ...onStage().map((entry: CastEntry<B>): number => entry.level.x));
    },
    staged: (): readonly B[] => onStage().map((entry: CastEntry<B>): B => entry.body),
    has: (key: string): boolean => entries.has(key),
    want(key: string, make: () => B | null, visible: boolean): boolean {
      seenByPlayer = visible;
      if (target?.key === key) return true;
      const entry: CastEntry<B> | null = entries.get(key) ?? start(key, make);
      if (entry === null) return false;
      turn += 1;
      entry.used = turn;
      target = entry;
      if (entry.ready) cue(entry);
      return true;
    },
    async ahead(key: string, make: () => B | null): Promise<void> {
      const known: CastEntry<B> | undefined = entries.get(key);
      if (known !== undefined) {
        await known.prepared;
        return;
      }
      if (entries.size >= parts.capacity()) return;
      await start(key, make)?.prepared;
    },
    rename(body: B, key: string): void {
      const entry: CastEntry<B> | undefined = [...entries.values()].find((each: CastEntry<B>): boolean => each.body === body);
      if (entry === undefined || entry.key === key) return;
      const other: CastEntry<B> | undefined = entries.get(key);
      if (other !== undefined && !other.staged) drop(other);
      entries.delete(entry.key);
      if (other?.staged === true) {
        other.key = `${key}#${entry.key}`;
        entries.set(other.key, other);
      }
      entry.key = key;
      entries.set(key, entry);
    },
    find: (fits: (body: B) => boolean): B | null => [...entries.values()].find((entry: CastEntry<B>): boolean => entry !== target && fits(entry.body))?.body ?? null,
    settled: (): Promise<void> => target?.prepared ?? Promise.resolve(),
    step(dt: number, still: boolean): number {
      const shown: readonly CastEntry<B>[] = onStage();
      const leaving: number = Math.max(0, ...shown.map((entry: CastEntry<B>): number => (entry === lead ? 0 : entry.level.x)));
      for (const entry of shown) stepEntry(entry, dt, still, leaving);
      const highest: number = Math.max(0, ...shown.map((entry: CastEntry<B>): number => entry.level.x));
      let cast: boolean = false;
      for (const entry of shown) {
        const casts: boolean = !cast && entry.level.x === highest;
        cast = cast || casts;
        entry.body.show(entry.level.x, casts);
        if (entry === lead || entry.level.x > 0) continue;
        entry.staged = false;
        entry.body.leave();
      }
      makeRoom();
      return shadowShare(shown.map((entry: CastEntry<B>): number => entry.level.x));
    },
    release(): void {
      for (const entry of entries.values()) {
        if (entry === lead) continue;
        if (entry.staged) {
          entry.staged = false;
          entry.body.leave();
        }
        if (target === entry) target = lead;
        drop(entry);
      }
      if (lead === null) return;
      lead.level.x = 1;
      lead.level.v = 0;
      lead.body.show(1, true);
    },
  };
}

import type { PlayerEventBody } from '../backend/api.ts';
import { eventZone, printable } from './crash-watch.ts';

export const FREEZE_WATCH = {
  freezeMs: 150,
  timesUsual: 3,
  asleepMs: 30_000,
  recentFrames: 120,
  leastFrames: 30,
  settleMs: 1000,
  spacingMs: 10_000,
  perPage: 20,
  keptLongFrames: 12,
  share: 0.5,
  unknown: -1,
} as const;

export type Busy = 'script' | 'browser' | 'outside' | 'unknown';

export interface LongFrame {
  readonly start: number;
  readonly end: number;
  readonly busyMs: number;
  readonly scriptMs: number;
  readonly longestMs: number;
  readonly longest: string;
}

export interface Blame {
  readonly busy: Busy;
  readonly scriptMs: number;
  readonly what: string;
}

export interface FreezeDeps {
  readonly explains: boolean;
  zone(): string;
  monsters(): number;
  during(since: number): string;
  clock(): number;
  report(event: PlayerEventBody): void;
}

export interface FrameStart {
  readonly now: number;
  readonly began: number;
  readonly gpuQueued: number;
  readonly firstFallback: boolean;
}

export interface FreezeWatch {
  frame(now: number, live: boolean, start?: FrameStart): void;
  worked(ms: number, drawn: boolean): void;
  longFrame(frame: LongFrame): void;
  hidden(): void;
}

interface Freeze {
  readonly timing: string;
  readonly from: number;
  readonly to: number;
  readonly usual: number;
  readonly at: number;
  readonly zone: string;
  readonly monsters: number;
  readonly during: string;
  readonly skipped: number;
}

export function usualFrame(recent: readonly number[]): number {
  const sorted: readonly number[] = recent.toSorted((a: number, b: number): number => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

export function blame(from: number, to: number, frames: readonly LongFrame[] | null): Blame {
  if (frames === null) return { busy: 'unknown', scriptMs: FREEZE_WATCH.unknown, what: '' };
  const wanted: number = (to - from) * FREEZE_WATCH.share;
  let busyMs: number = 0;
  let scriptMs: number = 0;
  let longest: LongFrame | null = null;
  for (const frame of frames) {
    const shared: number = Math.min(to, frame.end) - Math.max(from, frame.start);
    if (shared <= 0) continue;
    busyMs += Math.min(shared, frame.busyMs);
    scriptMs += Math.min(shared, frame.scriptMs);
    if (longest === null || frame.longestMs > longest.longestMs) longest = frame;
  }
  const busy: Busy = scriptMs >= wanted ? 'script' : busyMs >= wanted ? 'browser' : 'outside';
  return { busy, scriptMs, what: longest?.longest ?? '' };
}

function freezeEvent(freeze: Freeze, why: Blame): PlayerEventBody {
  return {
    kind: 'freeze',
    at: Math.round(freeze.at),
    zone: eventZone(freeze.zone),
    fields: {
      ms: Math.round(freeze.to - freeze.from),
      usual_ms: Math.round(freeze.usual),
      busy: why.busy,
      script_ms: Math.round(why.scriptMs),
      what: printable(why.busy === 'outside' || why.busy === 'unknown' ? freeze.timing + why.what : why.what),
      during: printable(freeze.during),
      monsters: freeze.monsters,
      skipped: freeze.skipped,
    },
  };
}

export function createFreezeWatch(deps: FreezeDeps): FreezeWatch {
  const recent: number[] = [];
  let longFrames: LongFrame[] = [];
  let slot: number = 0;
  let last: number | null = null;
  let prior: FrameStart | undefined;
  let workMs: number | null = null;
  let rendered: boolean = false;
  let pending: Freeze | null = null;
  let reported: number = 0;
  let reportedAt: number = -Infinity;
  let skipped: number = 0;
  const settle = (): void => {
    if (pending === null) return;
    const freeze: Freeze = pending;
    pending = null;
    deps.report(freezeEvent(freeze, blame(freeze.from, freeze.to, deps.explains ? longFrames : null)));
  };
  const froze = (from: number, to: number, usual: number, before: FrameStart | undefined, start: FrameStart | undefined, spent: number | null): void => {
    if (reported >= FREEZE_WATCH.perPage || to - reportedAt < FREEZE_WATCH.spacingMs) {
      skipped += 1;
      return;
    }
    settle();
    reported += 1;
    reportedAt = to;
    const timing: string = before === undefined || start === undefined || spent === null ? ''
      : `prev ${Math.round(spent)}ms ${rendered ? 'draw' : 'skip'} q${before.gpuQueued}>${start.gpuQueued} lag ${Math.round(before.began - from)}>${Math.round(start.began - to)}ms ${start.firstFallback ? 'timer ' : ''}`;
    pending = { from, to, usual, at: deps.clock(), zone: deps.zone(), monsters: deps.monsters(), during: deps.during(from), skipped, timing };
    skipped = 0;
  };
  return {
    worked(ms: number, drawn: boolean): void {
      workMs = ms;
      rendered = drawn;
    },
    frame(now: number, live: boolean, start?: FrameStart): void {
      const previous: number | null = last;
      const before: FrameStart | undefined = prior;
      const spent: number | null = workMs;
      prior = start;
      workMs = null;
      last = live ? now : null;
      if (pending !== null && now - pending.to >= FREEZE_WATCH.settleMs) settle();
      if (!live || previous === null) return;
      const ms: number = now - previous;
      if (ms <= 0 || ms >= FREEZE_WATCH.asleepMs) return;
      if (ms >= FREEZE_WATCH.freezeMs && recent.length >= FREEZE_WATCH.leastFrames) {
        const usual: number = usualFrame(recent);
        if (ms >= usual * FREEZE_WATCH.timesUsual) froze(previous, now, usual, before, start, spent);
      }
      recent[slot] = ms;
      slot = (slot + 1) % FREEZE_WATCH.recentFrames;
    },
    longFrame(frame: LongFrame): void {
      longFrames = [...longFrames.slice(1 - FREEZE_WATCH.keptLongFrames), frame];
    },
    hidden(): void {
      last = null;
      settle();
    },
  };
}

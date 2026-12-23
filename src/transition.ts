export const TRANSITION = {
  cleanFrames: 4,
  cleanFrameMs: 22,
  slackOverTypical: 1.5,
  steadyFrames: 8,
  typicalWindow: 30,
  settleMaxMs: 3000,
  lightFrom: 0.5,
  revealFrames: 2,
  revealMaxMs: 400,
} as const;

import type { ZoneDef } from '../sim/content/types.ts';
import type { WorldEvent } from '../sim/world/types.ts';
import type { Clock, Timers } from './backend/backend.ts';

export interface Veil {
  cover(colour: string | null): Promise<void>;
  readonly progress: (share: number) => void;
  lift(): Promise<void>;
}

export interface TransitionReport {
  readonly coverMs: number;
  readonly buildMs: number;
  readonly settleMs: number;
  readonly settled: boolean;
  readonly revealMs: number;
  readonly worstHiddenMs: number;
  readonly worstShownMs: number;
}

export interface BuiltZone {
  readonly ready: Promise<void>;
}

export interface ZoneTransition {
  readonly blocking: boolean;
  readonly building: boolean;
  readonly presenting: boolean;
  begin(swap: () => Promise<BuiltZone>, colour: string | null, reveal: () => void): void;
  frame(dtMs: number): void;
}

export interface TransitionDeps {
  readonly veil: Veil;
  readonly timers: Timers;
  readonly now: Clock;
  readonly onError: (error: unknown) => void;
  readonly onReport: (report: TransitionReport) => void;
}

type Phase = 'idle' | 'covering' | 'building' | 'settling' | 'revealing' | 'lifting';

interface WaitingChange {
  readonly swap: () => Promise<BuiltZone>;
  readonly colour: string | null;
  readonly reveal: () => void;
}

export function veilColour(zones: ReadonlyMap<string, ZoneDef>, events: readonly WorldEvent[]): string | null {
  for (const event of events) {
    if (event.type !== 'zone_changed') continue;
    const leaving: string | null = zones.get(event.from)?.ambience.background ?? null;
    const entering: string | null = zones.get(event.to)?.ambience.background ?? null;
    if (entering === null || leaving === null) return null;
    if ((zones.get(event.from)?.flash ?? null) !== null) return entering;
    if (isLight(entering) && !isLight(leaving)) return leaving;
    return entering;
  }
  return null;
}

export function isLight(colour: string | null): boolean {
  if (colour === null) return false;
  const hex: RegExpExecArray | null = /^#([0-9a-f]{6})$/i.exec(colour.trim());
  const digits: string | undefined = hex?.[1];
  if (digits === undefined) return false;
  const channel = (from: number): number => Number.parseInt(digits.slice(from, from + 2), 16) / 255;
  const luminance: number = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return luminance >= TRANSITION.lightFrom;
}

export function cleanFrameLimit(recent: readonly number[]): number {
  if (recent.length === 0) return TRANSITION.cleanFrameMs;
  const sorted: number[] = recent.toSorted((a: number, b: number): number => a - b);
  const median: number = sorted[Math.floor(sorted.length / 2)] ?? TRANSITION.cleanFrameMs;
  return Math.max(TRANSITION.cleanFrameMs, median * TRANSITION.slackOverTypical);
}

export function steadyFrameLimit(shown: readonly number[]): number | null {
  if (shown.length < TRANSITION.steadyFrames) return null;
  const last: readonly number[] = shown.slice(-TRANSITION.steadyFrames);
  const own: number = (last.reduce((sum: number, ms: number): number => sum + ms, 0) / last.length) * TRANSITION.slackOverTypical;
  return Math.max(...last) <= own ? own : null;
}

export function describeTransition(report: TransitionReport): string {
  const settle: string = report.settled ? 'settled' : 'gave up settling';
  return `Zone change: covered in ${report.coverMs.toFixed(0)} ms, built in ${report.buildMs.toFixed(0)} ms, ${settle} in ${report.settleMs.toFixed(0)} ms, revealed in ${report.revealMs.toFixed(0)} ms; worst frame ${report.worstShownMs.toFixed(1)} ms in view, ${report.worstHiddenMs.toFixed(1)} ms behind the veil`;
}

export function createZoneTransition(deps: TransitionDeps): ZoneTransition {
  const { veil, timers, now } = deps;
  let phase: Phase = 'idle';
  const recent: number[] = [];
  let shown: number[] = [];
  let limit: number = TRANSITION.cleanFrameMs;
  let clean: number = 0;
  let needed: number = TRANSITION.cleanFrames;
  let worstHidden: number = 0;
  let worstShown: number = 0;
  let settledNow: (() => void) | null = null;
  let waiting: WaitingChange | null = null;

  const settle = (frames: number, maxMs: number): Promise<boolean> =>
    new Promise<boolean>((resolve: (settled: boolean) => void): void => {
      clean = 0;
      needed = frames;
      shown = [];
      const cancel: () => void = timers.after(maxMs, (): void => {
        settledNow = null;
        resolve(false);
      });
      settledNow = (): void => {
        settledNow = null;
        cancel();
        resolve(true);
      };
    });

  const judge = (dtMs: number): void => {
    clean = dtMs <= limit ? clean + 1 : 0;
    shown.push(dtMs);
    const own: number | null = steadyFrameLimit(shown);
    if (own !== null) limit = Math.max(limit, own);
    if (own !== null || clean >= needed) settledNow?.();
  };

  const run = async (swap: () => Promise<BuiltZone>, colour: string | null, reveal: () => void): Promise<void> => {
    worstHidden = 0;
    worstShown = 0;
    limit = cleanFrameLimit(recent);
    const started: number = now();
    phase = 'covering';
    await veil.cover(colour);
    const covered: number = now();
    phase = 'building';
    const zone: BuiltZone = await swap();
    const built: number = now();
    phase = 'settling';
    await Promise.allSettled([zone.ready]);
    const settled: boolean = await settle(TRANSITION.cleanFrames, TRANSITION.settleMaxMs);
    const ready: number = now();
    phase = 'revealing';
    reveal();
    await settle(TRANSITION.revealFrames, TRANSITION.revealMaxMs);
    const revealed: number = now();
    phase = 'lifting';
    await veil.lift();
    phase = 'idle';
    deps.onReport({ coverMs: covered - started, buildMs: built - covered, settleMs: ready - built, settled, revealMs: revealed - ready, worstHiddenMs: worstHidden, worstShownMs: worstShown });
  };

  const start = (swap: () => Promise<BuiltZone>, colour: string | null, reveal: () => void): void => {
    run(swap, colour, reveal)
      .catch((error: unknown): void => {
        settledNow = null;
        phase = 'idle';
        veil.lift().catch((): void => undefined);
        deps.onError(error);
      })
      .finally((): void => {
        const next: WaitingChange | null = waiting;
        waiting = null;
        if (next !== null) start(next.swap, next.colour, next.reveal);
      });
  };

  return {
    get blocking(): boolean {
      return phase !== 'idle' && phase !== 'lifting';
    },
    get building(): boolean {
      return phase === 'building';
    },
    get presenting(): boolean {
      return phase === 'idle' || phase === 'settling' || phase === 'revealing' || phase === 'lifting';
    },
    begin(swap: () => Promise<BuiltZone>, colour: string | null, reveal: () => void): void {
      if (phase !== 'idle') {
        waiting = { swap, colour, reveal };
        return;
      }
      start(swap, colour, reveal);
    },
    frame(dtMs: number): void {
      switch (phase) {
        case 'idle':
          recent.push(dtMs);
          if (recent.length > TRANSITION.typicalWindow) recent.shift();
          return;
        case 'covering':
        case 'lifting':
          worstShown = Math.max(worstShown, dtMs);
          return;
        case 'building':
          worstHidden = Math.max(worstHidden, dtMs);
          return;
        case 'settling':
        case 'revealing':
          worstHidden = Math.max(worstHidden, dtMs);
          judge(dtMs);
          return;
      }
    },
  };
}

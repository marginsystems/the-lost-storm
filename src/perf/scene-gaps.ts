import type { PerfWindowBody } from '../backend/api.ts';

export const SCENE_GAPS = {
  query: 'frameGaps',
  longMs: 100,
  majority: 0.5,
} as const;

export interface GapSample {
  readonly ms: number;
  readonly lag: number;
  readonly work: number;
  readonly skipped: number;
  readonly queued: number;
}

export interface GapSummary {
  total: number;
  late: number;
  busy: number;
  deferred: number;
  other: number;
  resized: number;
  entry: number;
  worst: GapSample | null;
}

export interface SceneGaps {
  scene(previous: number | null, now: number, began: number, deferred: boolean, zone: string): void;
  worked(ms: number, queued: number): void;
  resized(at: number): void;
  close(report: PerfWindowBody | null): void;
}

function emptySummary(): GapSummary {
  return { total: 0, late: 0, busy: 0, deferred: 0, other: 0, resized: 0, entry: 0, worst: null };
}

export function createSceneGaps(report: (window: PerfWindowBody, summary: GapSummary) => void): SceneGaps {
  let summary: GapSummary = emptySummary();
  let lag: number = 0;
  let work: number = 0;
  let queued: number = 0;
  let skipped: number = 0;
  let lastSceneZone: string | null = null;
  let resizeAt: number = -Infinity;
  return {
    scene(previous: number | null, now: number, began: number, deferred: boolean, zone: string): void {
      if (deferred) {
        skipped += 1;
        lag = Math.max(lag, began - now);
        return;
      }
      if (previous !== null && now - previous > SCENE_GAPS.longMs) {
        const ms: number = now - previous;
        summary.total += 1;
        if (lag >= ms * SCENE_GAPS.majority) summary.late += 1;
        else if (work >= ms * SCENE_GAPS.majority) summary.busy += 1;
        else if (skipped > 0) summary.deferred += 1;
        else summary.other += 1;
        if (resizeAt >= previous && resizeAt < now) summary.resized += 1;
        if (zone !== lastSceneZone) summary.entry += 1;
        if (summary.worst === null || ms > summary.worst.ms) {
          summary.worst = { ms, lag, work, queued, skipped };
        }
      }
      lastSceneZone = zone;
      lag = Math.max(0, began - now);
      work = 0;
      queued = 0;
      skipped = 0;
    },
    worked(ms: number, depth: number): void {
      work += ms;
      queued = Math.max(queued, depth);
    },
    resized(at: number): void {
      resizeAt = at;
    },
    close(window: PerfWindowBody | null): void {
      if (window !== null) report(window, summary);
      summary = emptySummary();
    },
  };
}

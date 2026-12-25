import type { Timers } from '../backend/backend.ts';

export const BANNER_POINTS = {
  leaveMs: 900,
  gapMs: 130,
  spanMs: 780,
} as const;

export interface BannerPointsDeps<Line> {
  readonly timers: Timers;
  readonly write: (line: Line, count: number) => void;
  readonly send: (line: Line) => void;
}

export interface BannerPoints<Line> {
  begin(line: Line, count: number): void;
  more(count: number): void;
  end(): void;
}

interface Standing<Line> {
  readonly line: Line;
  count: number;
  sent: number;
}

export function createBannerPoints<Line>(deps: BannerPointsDeps<Line>): BannerPoints<Line> {
  let standing: Standing<Line> | null = null;
  let waiting: (() => void) | null = null;
  const leave = (): void => {
    waiting?.();
    waiting = null;
    if (standing === null) return;
    const { line, count, sent } = standing;
    const leaving: number = count - sent;
    standing.sent = count;
    const gap: number = Math.min(BANNER_POINTS.gapMs, BANNER_POINTS.spanMs / Math.max(1, leaving));
    for (let mote: number = 0; mote < leaving; mote += 1) deps.timers.after(mote * gap, (): void => deps.send(line));
  };
  const end = (): void => {
    leave();
    standing = null;
  };
  return {
    end,
    begin(line: Line, count: number): void {
      end();
      standing = { line, count, sent: 0 };
      waiting = deps.timers.after(BANNER_POINTS.leaveMs, leave);
    },
    more(count: number): void {
      if (standing === null) return;
      standing.count += count;
      deps.write(standing.line, standing.count);
      if (waiting === null) leave();
    },
  };
}

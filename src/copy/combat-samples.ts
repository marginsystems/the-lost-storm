import type { CopyQuality, CopyServerFrame } from '../../sim/copy/protocol.ts';

const SAMPLE = { windowMs: 5000, maxBytes: 50_000_000, msPerSecond: 1000, max: 48, maxPending: 240, limit: 60000, cm: 100 } as const;

export interface CombatSamples {
  sent(seq: number, at: number): void;
  frame(frame: CopyServerFrame, at: number, bytes?: number): void;
  correction(metres: number): void;
  reconnect(at: number): void;
  finish(at: number): CopyQuality | undefined;
}

function bounded(value: number): number {
  return Math.max(0, Math.min(SAMPLE.limit, Math.round(value)));
}

export function combatSamples(send: (text: string) => void): CombatSamples {
  const sent: Map<number, number> = new Map();
  const ages: number[] = [];
  let frames: number = 0;
  let traffic: number = 0;
  let started: number = 0;
  let prior: number | null = null;
  let lastGap: number | null = null;
  let longest: number = 0;
  let jitter: number = 0;
  let correction: number = 0;
  let since: number | null = null;
  let recovery: number | null = null;
  let lastDropped: number = 0;
  let dropped: number = 0;
  const reset = (at: number): void => {
    frames = 0;
    traffic = 0;
    started = at;
    longest = 0;
    jitter = 0;
    correction = 0;
    ages.length = 0;
    recovery = null;
  };
  const report = (at: number): CopyQuality => {
    const bytesPerSec: number = Math.min(SAMPLE.maxBytes, Math.round(traffic * SAMPLE.msPerSecond / Math.max(1, at - started)));
    const value: CopyQuality = { type: 'copy_quality', bytesPerSec, ages: ages.slice(), gap: longest, jitter, correction, recovery, drops: bounded(dropped - lastDropped) };
    lastDropped = dropped;
    reset(at);
    return value;
  };
  return {
    finish: (at: number): CopyQuality | undefined => frames > 0 || correction > 0 ? report(at) : undefined,
    sent(seq, at): void {
      sent.set(seq, at);
      const first: number | undefined = sent.keys().next().value;
      if (sent.size > SAMPLE.maxPending && first !== undefined) sent.delete(first);
    },
    correction(metres): void {
      correction = Math.max(correction, bounded(metres * SAMPLE.cm));
    },
    reconnect(at): void {
      since ??= at;
    },
    frame(frame, at, bytes = 0): void {
      if (frame.type !== 'copy_frame') {
        sent.clear();
        reset(at);
        prior = null;
        lastGap = null;
        lastDropped = 0;
        dropped = 0;
        if (frame.type === 'copy_left') since = null;
        return;
      }
      if (frame.frameSeq === undefined) return;
      dropped = frame.dropped ?? dropped;
      frames += 1;
      traffic += bytes;
      if (since !== null) {
        recovery = bounded(at - since);
        since = null;
      }
      if (prior !== null) {
        const gap: number = bounded(at - prior);
        longest = Math.max(longest, gap);
        if (lastGap !== null) jitter = Math.max(jitter, Math.abs(gap - lastGap));
        lastGap = gap;
      }
      prior = at;
      if (frame.ack !== null) {
        const issued: number | undefined = sent.get(frame.ack);
        if (issued !== undefined && ages.length < SAMPLE.max) ages.push(bounded(at - issued));
        for (const seq of sent.keys()) {
          if (seq > frame.ack) break;
          sent.delete(seq);
        }
      }
      if (at - started < SAMPLE.windowMs) return;
      send(JSON.stringify(report(at)));
    },
  };
}

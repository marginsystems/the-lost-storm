import type { LongFrame } from './freeze-watch.ts';

const LONG_FRAMES = {
  entry: 'long-animation-frame',
  unblockedMs: 50,
} as const;

function isRecord(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function read(source: object, key: string): unknown {
  return Reflect.get(source, key);
}

function amount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function busyFor(blockedMs: number): number {
  return blockedMs > 0 ? blockedMs + LONG_FRAMES.unblockedMs : 0;
}

export function readLongFrame(entry: unknown): LongFrame | null {
  if (!isRecord(entry)) return null;
  const start: unknown = read(entry, 'startTime');
  const duration: unknown = read(entry, 'duration');
  if (typeof start !== 'number' || typeof duration !== 'number') return null;
  const listed: unknown = read(entry, 'scripts');
  const scripts: readonly unknown[] = Array.isArray(listed) ? listed : [];
  let scriptMs: number = 0;
  let longestMs: number = 0;
  let longest: string = '';
  for (const script of scripts) {
    if (!isRecord(script)) continue;
    const ms: number = amount(read(script, 'duration'));
    scriptMs += ms;
    if (ms <= longestMs) continue;
    longestMs = ms;
    longest = [text(read(script, 'invoker')), text(read(script, 'sourceFunctionName'))].filter((part: string): boolean => part !== '').join(' ');
  }
  return { start, end: start + duration, busyMs: busyFor(amount(read(entry, 'blockingDuration'))), scriptMs, longestMs, longest };
}

export function watchLongFrames(seen: (frame: LongFrame) => void): boolean {
  if (typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes.includes(LONG_FRAMES.entry)) return false;
  const observer: PerformanceObserver = new PerformanceObserver((list: PerformanceObserverEntryList): void => {
    for (const entry of list.getEntries()) {
      const frame: LongFrame | null = readLongFrame(entry);
      if (frame !== null) seen(frame);
    }
  });
  observer.observe({ type: LONG_FRAMES.entry });
  return true;
}

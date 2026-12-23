export interface BladePoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface BladeFrame {
  readonly time: number;
  readonly tip: BladePoint;
  readonly hilt: BladePoint;
}

export interface BladePath {
  readonly frames: readonly BladeFrame[];
  readonly from: number;
  readonly to: number;
  readonly length: number;
}

export const BLADE_PATH = {
  segments: 40,
  slowest: 0.24,
  shortest: 1.1,
  before: 0.34,
  after: 0.42,
  samples: 72,
  smoothing: 5,
} as const;

function gap(from: BladePoint, to: BladePoint): number {
  return Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
}

function between(from: BladePoint, to: BladePoint, share: number): BladePoint {
  return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, z: from.z + (to.z - from.z) * share };
}

export function sampleTimes(duration: number, impact: number): number[] {
  const from: number = Math.max(0, impact - BLADE_PATH.before);
  const to: number = Math.min(duration, impact + BLADE_PATH.after);
  return Array.from({ length: BLADE_PATH.samples + 1 }, (_: unknown, index: number): number => from + ((to - from) * index) / BLADE_PATH.samples);
}

export function strikeOf(sampled: readonly BladeFrame[]): readonly BladeFrame[] {
  const speeds: number[] = sampled.slice(1).map((frame: BladeFrame, index: number): number => {
    const before: BladeFrame = sampled[index] ?? frame;
    const step: number = frame.time - before.time;
    return step > 0 ? gap(before.tip, frame.tip) / step : 0;
  });
  const peak: number = Math.max(0, ...speeds);
  if (peak <= 0) return [];
  const top: number = speeds.indexOf(peak);
  let first: number = top;
  let last: number = top;
  while (first > 0 && (speeds[first - 1] ?? 0) >= peak * BLADE_PATH.slowest) first -= 1;
  while (last + 1 < speeds.length && (speeds[last + 1] ?? 0) >= peak * BLADE_PATH.slowest) last += 1;
  return sampled.slice(first, last + 2);
}

function eased(before: BladePoint, at: BladePoint, after: BladePoint): BladePoint {
  return between(at, between(before, after, 0.5), 0.5);
}

export function smoothed(frames: readonly BladeFrame[], passes: number): readonly BladeFrame[] {
  let current: readonly BladeFrame[] = frames;
  for (let pass: number = 0; pass < passes; pass += 1) {
    const last: readonly BladeFrame[] = current;
    current = last.map((frame: BladeFrame, index: number): BladeFrame => {
      const before: BladeFrame | undefined = last[index - 1];
      const after: BladeFrame | undefined = last[index + 1];
      if (before === undefined || after === undefined) return frame;
      return { time: frame.time, tip: eased(before.tip, frame.tip, after.tip), hilt: eased(before.hilt, frame.hilt, after.hilt) };
    });
  }
  return current;
}

export function bladePath(sampled: readonly BladeFrame[]): BladePath | null {
  const strike: readonly BladeFrame[] = strikeOf(sampled);
  const travelled: number[] = [0];
  for (let index: number = 1; index < strike.length; index += 1) {
    const from: BladeFrame | undefined = strike[index - 1];
    const to: BladeFrame | undefined = strike[index];
    if (from === undefined || to === undefined) continue;
    travelled.push((travelled[index - 1] ?? 0) + gap(from.tip, to.tip));
  }
  const length: number = travelled[travelled.length - 1] ?? 0;
  if (length < BLADE_PATH.shortest) return null;
  const frames: BladeFrame[] = [];
  let at: number = 0;
  for (let segment: number = 0; segment <= BLADE_PATH.segments; segment += 1) {
    const wanted: number = (length * segment) / BLADE_PATH.segments;
    while (at + 2 < travelled.length && (travelled[at + 1] ?? 0) < wanted) at += 1;
    const from: BladeFrame | undefined = strike[at];
    const to: BladeFrame | undefined = strike[at + 1];
    if (from === undefined || to === undefined) return null;
    const low: number = travelled[at] ?? 0;
    const high: number = travelled[at + 1] ?? low;
    const share: number = high > low ? Math.min(1, (wanted - low) / (high - low)) : 0;
    frames.push({ time: from.time + (to.time - from.time) * share, tip: between(from.tip, to.tip, share), hilt: between(from.hilt, to.hilt, share) });
  }
  return { frames: smoothed(frames, BLADE_PATH.smoothing), from: frames[0]?.time ?? 0, to: frames[frames.length - 1]?.time ?? 0, length };
}

export function headAt(path: BladePath, time: number): number {
  if (time <= path.from) return 0;
  if (time >= path.to) return 1;
  let low: number = 0;
  let high: number = path.frames.length - 1;
  while (high - low > 1) {
    const middle: number = (low + high) >> 1;
    if ((path.frames[middle]?.time ?? 0) <= time) low = middle;
    else high = middle;
  }
  const from: number = path.frames[low]?.time ?? 0;
  const to: number = path.frames[high]?.time ?? from;
  return (low + (to > from ? (time - from) / (to - from) : 0)) / (path.frames.length - 1);
}

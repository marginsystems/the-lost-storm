import type { AnimationClip, Object3D } from 'three';
import type { BladeFrame, BladePoint } from './blade-path.ts';
import { bladeSamples, heldBlade, type Blade } from './blade-sampler.ts';
import type { ActionClip, RigInstance } from './character-loader.ts';
import { easeInOut } from './motion-blend.ts';

const SAMPLE = { intervals: 36, tailIntervals: 64, pathWeight: 0.76, followWeight: 0.72, gripWeight: 0.33, shortest: 0.25, linkedLead: 0.79, entry: 0.2 } as const;
const SETTLE = { minTravel: 2.8, fullTravel: 5.2, quiet: 0.18, brake: 0.5 } as const;

interface StrikeArc {
  readonly time: number;
  readonly distance: number;
}

interface StrikePath {
  readonly attack: readonly StrikeArc[];
  readonly follow: readonly StrikeArc[];
}

export interface StrikeClock {
  readonly tail: number;
  approach(phase: number): number;
  recover(phase: number): number;
}

const arcs = new WeakMap<Object3D, WeakMap<AnimationClip, StrikePath>>();

function gap(a: BladePoint, b: BladePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function distances(frames: readonly BladeFrame[]): StrikeArc[] {
  let distance: number = 0;
  return frames.map((frame: BladeFrame, i: number): StrikeArc => {
    const last: BladeFrame | undefined = frames[i - 1];
    if (last !== undefined) distance += gap(last.tip, frame.tip) + SAMPLE.gripWeight * gap(last.hilt, frame.hilt);
    return { time: frame.time, distance };
  });
}

function followThrough(frames: readonly BladeFrame[]): StrikeArc[] {
  const path: StrikeArc[] = distances(frames);
  let peak: number = 0;
  let last: number = 0;
  for (const [index, arc] of path.entries()) {
    const travel: number = arc.distance - last;
    peak = Math.max(peak, travel);
    last = arc.distance;
    if (last >= SETTLE.fullTravel || (last > SETTLE.minTravel && travel < peak * SETTLE.quiet)) return path.slice(0, index + 1);
  }
  return path;
}

function strikeArc(rig: RigInstance, blade: Blade, entry: ActionClip, windupOnly: boolean): StrikePath {
  const held = arcs.get(blade.holder) ?? new WeakMap<AnimationClip, StrikePath>();
  const known: StrikePath | undefined = held.get(entry.clip);
  if (known !== undefined && known.attack.at(-1)?.time === entry.impactTime && (windupOnly || known.follow.length > 0)) return known;
  const samples: number[] = Array.from({ length: SAMPLE.intervals + 1 }, (_: unknown, i: number): number => entry.impactTime * (i / SAMPLE.intervals));
  const tail: number = entry.clip.duration - entry.impactTime;
  if (!windupOnly) for (let i: number = 1; i <= SAMPLE.tailIntervals; i++) samples.push(entry.impactTime + tail * (i / SAMPLE.tailIntervals));
  const frames: BladeFrame[] = bladeSamples(rig, blade, entry.clip, samples);
  const arc: StrikePath = { attack: distances(frames.slice(0, SAMPLE.intervals + 1)), follow: windupOnly ? [] : followThrough(frames.slice(SAMPLE.intervals)) };
  held.set(entry.clip, arc);
  arcs.set(blade.holder, held);
  return arc;
}

function distanceAt(arc: readonly StrikeArc[], from: number, to: number): number {
  const sample: number = from / to * SAMPLE.intervals;
  const index: number = Math.floor(sample);
  const a: number = arc[index]?.distance ?? 0;
  const b: number = arc[index + 1]?.distance ?? a;
  return a + (b - a) * (sample - index);
}

function clockTime(arc: readonly StrikeArc[], from: number, to: number, start: number, phase: number, weight: number): number {
  const length: number = (arc.at(-1)?.distance ?? start) - start;
  if (phase >= 1) return to;
  if (length < SAMPLE.shortest) return from + phase * (to - from);
  let left: number = 0;
  let time: number = from;
  for (const sample of arc) {
    if (sample.time <= from) continue;
    const right: number = weight * (sample.distance - start) / length + (1 - weight) * (sample.time - from) / (to - from);
    if (phase <= right) return time + (sample.time - time) * (phase - left) / (right - left);
    left = right;
    time = sample.time;
  }
  return to;
}

export function strikeClock(rig: RigInstance, entry: ActionClip, from: number, linked: boolean = false, windupOnly: boolean = false): StrikeClock | undefined {
  const to: number = entry.impactTime;
  if (from >= to) return undefined;
  const blade: Blade | null = heldBlade(rig);
  if (blade === null) return undefined;
  const { attack, follow } = strikeArc(rig, blade, entry, windupOnly);
  const start: number = distanceAt(attack, from, to);
  if ((attack.at(-1)?.distance ?? start) - start < SAMPLE.shortest) return undefined;
  return {
    tail: windupOnly ? 0 : entry.clip.duration - to,
    approach(progress: number): number {
      const lead: number = linked ? SAMPLE.linkedLead * easeInOut(progress / SAMPLE.entry) : 0;
      return clockTime(attack, from, to, start, lead + (1 - lead) * progress, SAMPLE.pathWeight);
    },
    recover(progress: number): number {
      if (windupOnly) return to;
      const phase: number = progress + SETTLE.brake * progress * (1 - progress * progress);
      return clockTime(follow, to, follow.at(-1)?.time ?? entry.clip.duration, 0, phase, SAMPLE.followWeight);
    },
  };
}

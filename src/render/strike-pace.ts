import type { AnimationClip, Object3D } from 'three';
import type { BladeFrame, BladePoint } from './blade-path.ts';
import { bladeSamples, heldBlade, type Blade } from './blade-sampler.ts';
import type { ActionClip, RigInstance } from './character-loader.ts';
import { easeInOut } from './motion-blend.ts';

const SAMPLE = { intervals: 36, pathWeight: 0.76, gripWeight: 0.33, shortest: 0.25, linkedLead: 0.62, entry: 0.25 } as const;

interface StrikeArc {
  readonly time: number;
  readonly distance: number;
}

export type StrikeClock = (phase: number) => number;

const arcs = new WeakMap<Object3D, WeakMap<AnimationClip, readonly StrikeArc[]>>();

function gap(a: BladePoint, b: BladePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function strikeArc(rig: RigInstance, blade: Blade, entry: ActionClip): readonly StrikeArc[] {
  const held = arcs.get(blade.holder) ?? new WeakMap<AnimationClip, readonly StrikeArc[]>();
  const known: readonly StrikeArc[] | undefined = held.get(entry.clip);
  if (known !== undefined && known.at(-1)?.time === entry.impactTime) return known;
  const samples: number[] = Array.from({ length: SAMPLE.intervals + 1 }, (_: unknown, i: number): number => entry.impactTime * (i / SAMPLE.intervals));
  const frames: BladeFrame[] = bladeSamples(rig, blade, entry.clip, samples);
  let distance: number = 0;
  const arc: StrikeArc[] = frames.map((frame: BladeFrame, i: number): StrikeArc => {
    const last: BladeFrame | undefined = frames[i - 1];
    if (last !== undefined) distance += gap(last.tip, frame.tip) + SAMPLE.gripWeight * gap(last.hilt, frame.hilt);
    return { time: frame.time, distance };
  });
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

export function strikeClock(rig: RigInstance, entry: ActionClip, from: number, linked: boolean = false): StrikeClock | undefined {
  const to: number = entry.impactTime;
  if (from >= to) return undefined;
  const blade: Blade | null = heldBlade(rig);
  if (blade === null) return undefined;
  const arc: readonly StrikeArc[] = strikeArc(rig, blade, entry);
  const start: number = distanceAt(arc, from, to);
  const length: number = (arc.at(-1)?.distance ?? start) - start;
  if (length < SAMPLE.shortest) return undefined;
  return (progress: number): number => {
    const lead: number = linked ? SAMPLE.linkedLead * easeInOut(progress / SAMPLE.entry) : 0;
    const phase: number = lead + (1 - lead) * progress;
    let left: number = 0;
    let time: number = from;
    for (const sample of arc) {
      if (sample.time <= from) continue;
      const right: number = SAMPLE.pathWeight * (sample.distance - start) / length + (1 - SAMPLE.pathWeight) * (sample.time - from) / (to - from);
      if (phase <= right) return time + (sample.time - time) * (phase - left) / (right - left);
      left = right;
      time = sample.time;
    }
    return to;
  };
}

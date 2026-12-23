import type { AnimationClip, Interpolant, KeyframeTrack, Object3D } from 'three';
import { LinearInterpolant, Matrix4, PropertyBinding, Quaternion, QuaternionLinearInterpolant, Vector3 } from 'three';

const QUATERNION_WIDTH: number = 4;
const VECTOR_WIDTH: number = 3;

export const FALL_SHAPE = {
  samples: 48,
  buckle: 0.9,
  lead: 0.05,
  headLow: 0.32,
  hipsLow: 0.42,
  stretched: 0.25,
  byHeight: 0.62,
} as const;

export interface CoursePoint {
  readonly time: number;
  readonly fallen: number;
}

export interface FallShape {
  readonly from: number;
  readonly land: number;
  readonly end: number;
  readonly heading: number | null;
  readonly course: readonly CoursePoint[];
}

interface Link {
  readonly rest: Object3D;
  readonly move: Interpolant | null;
  readonly turn: Interpolant | null;
}

interface Sample {
  readonly time: number;
  readonly hips: Vector3;
  readonly head: Vector3;
}

function trackOf(clip: AnimationClip, node: string, property: string): Interpolant | null {
  const track: KeyframeTrack | undefined = clip.tracks.find((candidate: KeyframeTrack): boolean => {
    const parsed: { readonly nodeName: string; readonly propertyName: string } = PropertyBinding.parseTrackName(candidate.name);
    return parsed.nodeName === node && parsed.propertyName === property;
  });
  if (track === undefined) return null;
  return property === 'quaternion' ? new QuaternionLinearInterpolant(track.times, track.values, QUATERNION_WIDTH) : new LinearInterpolant(track.times, track.values, VECTOR_WIDTH);
}

function chainTo(root: Object3D, joint: Object3D, clip: AnimationClip): Link[] {
  const chain: Link[] = [];
  for (let node: Object3D | null = joint; node !== null && node !== root; node = node.parent) {
    chain.unshift({ rest: node, move: trackOf(clip, node.name, 'position'), turn: trackOf(clip, node.name, 'quaternion') });
  }
  return chain;
}

function placeAt(chain: readonly Link[], time: number): Vector3 {
  const whole: Matrix4 = new Matrix4();
  const local: Matrix4 = new Matrix4();
  const move: Vector3 = new Vector3();
  const turn: Quaternion = new Quaternion();
  for (const link of chain) {
    if (link.move === null) move.copy(link.rest.position);
    else move.fromArray(link.move.evaluate(time));
    if (link.turn === null) turn.copy(link.rest.quaternion);
    else turn.fromArray(link.turn.evaluate(time)).normalize();
    whole.multiply(local.compose(move, turn, link.rest.scale));
  }
  return new Vector3().setFromMatrixPosition(whole);
}

function courseOf(samples: readonly Sample[], from: number, land: number): CoursePoint[] {
  const between: readonly Sample[] = samples.filter((sample: Sample): boolean => sample.time > from && sample.time < land);
  const high: number = Math.max(0, ...between.slice(0, 1).map((sample: Sample): number => sample.head.y + sample.hips.y));
  const low: number = Math.min(high, ...samples.filter((sample: Sample): boolean => sample.time >= land).slice(0, 1).map((sample: Sample): number => sample.head.y + sample.hips.y));
  let deepest: number = 0;
  const inner: CoursePoint[] = between.map((sample: Sample): CoursePoint => {
    const dropped: number = high > low ? (high - sample.head.y - sample.hips.y) / (high - low) : 0;
    deepest = Math.min(1, Math.max(deepest, dropped));
    const passed: number = (sample.time - from) / (land - from);
    return { time: sample.time, fallen: deepest * FALL_SHAPE.byHeight + passed * (1 - FALL_SHAPE.byHeight) };
  });
  return [{ time: from, fallen: 0 }, ...inner, { time: land, fallen: 1 }];
}

export function timeFallen(shape: Pick<FallShape, 'course' | 'land'>, share: number): number {
  const next: number = shape.course.findIndex((point: CoursePoint): boolean => point.fallen >= share);
  const above: CoursePoint | undefined = shape.course[next];
  const below: CoursePoint | undefined = shape.course[next - 1];
  if (above === undefined) return shape.land;
  if (below === undefined || above.fallen <= below.fallen) return above.time;
  return below.time + ((above.time - below.time) * (share - below.fallen)) / (above.fallen - below.fallen);
}

export function fallShape(root: Object3D, clip: AnimationClip, hips: Object3D, head: Object3D): FallShape {
  const hipsChain: readonly Link[] = chainTo(root, hips, clip);
  const headChain: readonly Link[] = chainTo(root, head, clip);
  const samples: readonly Sample[] = Array.from({ length: FALL_SHAPE.samples + 1 }, (_: unknown, index: number): Sample => {
    const time: number = (clip.duration * index) / FALL_SHAPE.samples;
    return { time, hips: placeAt(hipsChain, time), head: placeAt(headChain, time) };
  });
  const hipsTall: number = Math.max(...samples.map((sample: Sample): number => sample.hips.y));
  const headTall: number = Math.max(...samples.map((sample: Sample): number => sample.head.y));
  const upright: number = samples.findIndex((sample: Sample): boolean => sample.hips.y >= hipsTall);
  const buckled: Sample | undefined = samples.slice(Math.max(0, upright)).find((sample: Sample): boolean => sample.hips.y < hipsTall * FALL_SHAPE.buckle);
  const lastHigh: number = samples.findLastIndex((sample: Sample): boolean => sample.head.y > headTall * FALL_SHAPE.headLow || sample.hips.y > hipsTall * FALL_SHAPE.hipsLow);
  const land: number = samples[lastHigh + 1]?.time ?? clip.duration;
  const from: number = Math.min(land, Math.max(0, (buckled?.time ?? 0) - FALL_SHAPE.lead - clip.duration / FALL_SHAPE.samples));
  const last: Sample | undefined = samples.at(-1);
  const x: number = last === undefined ? 0 : last.head.x - last.hips.x;
  const z: number = last === undefined ? 0 : last.head.z - last.hips.z;
  return { from, land, end: clip.duration, heading: Math.hypot(x, z) < headTall * FALL_SHAPE.stretched ? null : Math.atan2(x, z), course: courseOf(samples, from, land) };
}

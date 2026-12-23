import type { AnimationClip, Interpolant, KeyframeTrack } from 'three';
import { LinearInterpolant, Quaternion, QuaternionKeyframeTrack, QuaternionLinearInterpolant } from 'three';

export const QUICK_FLINCH = {
  step: 1 / 30,
  awake: 0.5,
} as const;

const FINGER: RegExp = /^(thumb|index|middle|ring|pinky)/i;

function readerOf(track: KeyframeTrack): Interpolant {
  return track instanceof QuaternionKeyframeTrack ? new QuaternionLinearInterpolant(track.times, track.values, track.getValueSize()) : new LinearInterpolant(track.times, track.values, track.getValueSize());
}

function motionOf(clip: AnimationClip): number[] {
  const steps: number = Math.floor(clip.duration / QUICK_FLINCH.step);
  const motion: number[] = Array.from({ length: steps }, (): number => 0);
  const from: Quaternion = new Quaternion();
  const to: Quaternion = new Quaternion();
  for (const track of clip.tracks) {
    if (!(track instanceof QuaternionKeyframeTrack) || FINGER.test(track.name)) continue;
    const reader: Interpolant = readerOf(track);
    from.fromArray(reader.evaluate(0));
    for (let step: number = 0; step < steps; step += 1) {
      to.fromArray(reader.evaluate((step + 1) * QUICK_FLINCH.step));
      motion[step] = (motion[step] ?? 0) + from.angleTo(to);
      from.copy(to);
    }
  }
  return motion;
}

export function stillFor(clip: AnimationClip): number {
  const motion: readonly number[] = motionOf(clip);
  const peak: number = Math.max(0, ...motion);
  const first: number = peak <= 0 ? 0 : motion.findIndex((amount: number): boolean => amount >= peak * QUICK_FLINCH.awake);
  return first * QUICK_FLINCH.step;
}

function startLater(track: KeyframeTrack, start: number): KeyframeTrack {
  const width: number = track.getValueSize();
  const kept: number = track.times.findIndex((time: number): boolean => time > start);
  const opening: number[] = Array.from(readerOf(track).evaluate(start)).slice(0, width);
  const times: number[] = kept < 0 ? [] : Array.from(track.times.slice(kept), (time: number): number => time - start);
  const values: number[] = kept < 0 ? [] : Array.from(track.values.slice(kept * width));
  const later: KeyframeTrack = track.clone();
  later.times = Float32Array.from([0, ...times]);
  later.values = Float32Array.from([...opening, ...values]);
  return later;
}

export function quickFlinch(clip: AnimationClip): AnimationClip {
  const start: number = stillFor(clip);
  if (start <= 0) return clip;
  const quick: AnimationClip = clip.clone();
  quick.tracks = clip.tracks.map((track: KeyframeTrack): KeyframeTrack => startLater(track, start));
  quick.duration = clip.duration - start;
  return quick;
}

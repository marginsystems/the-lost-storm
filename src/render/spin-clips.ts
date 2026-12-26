import type { AnimationAction, Object3D } from 'three';
import { findNode, type ActionClip, type RigInstance } from './character-loader.ts';
import { actionClip } from './actor-clips.ts';
import type { ClipPlayer } from './clip-player.ts';
import type { SpinPose } from './spin-view.ts';
import type { SpinClips } from './spin-style.ts';

export const SPIN_CLIPS = {
  loopFade: 0.08,
  settle: 0.001,
  gather: 0.31,
  recover: 0.46,
  arcBefore: 0.048,
  arcAfter: 0.088,
  arcRate: 0.5,
  follow: 1.35,
} as const;

export function sweepTime(contact: number, duration: number, turned: number): number {
  const low: number = Math.max(0, contact - SPIN_CLIPS.arcBefore);
  const high: number = Math.min(duration, contact + SPIN_CLIPS.arcAfter);
  return low + (high - low) * (1 - Math.cos(turned * SPIN_CLIPS.arcRate)) / 2;
}

export interface ClipSpin {
  readonly clips: SpinClips;
  readonly pivot: Object3D | null;
  loop: AnimationAction | null;
}

export function startClipSpin(root: Object3D, clips: SpinClips): ClipSpin {
  return { clips, pivot: clips.pivot === 'hips' ? null : (findNode(root, clips.pivot) ?? null), loop: null };
}

export function loopDue(spin: ClipSpin | null, current: AnimationAction): spin is ClipSpin {
  return spin !== null && spin.loop === null && current.time >= current.getClip().duration - SPIN_CLIPS.settle;
}

export interface SpinPlayback {
  readonly sequence: ClipSpin | null;
  readonly sweep: ActionClip | null;
  readonly action: AnimationAction | null;
}

export function spinWeight(layers: Set<AnimationAction>, pose: AnimationAction | null): number {
  if (pose !== null && pose.enabled) layers.add(pose);
  let weight: number = 0;
  for (const layer of layers) {
    if (layer.enabled) weight += layer.getEffectiveWeight();
    else layers.delete(layer);
  }
  return Math.min(1, weight);
}

export function enterSpin(rig: RigInstance, clips: ClipPlayer, pose: SpinPose, animation: string, fade: number, fraction: number): SpinPlayback {
  const names: SpinClips | null = pose.clips;
  const loop: ActionClip | undefined = names === null ? undefined : actionClip(rig, names.loop);
  const opening: ActionClip | undefined = names === null ? undefined : actionClip(rig, names.start);
  if (names !== null && opening !== undefined && loop !== undefined && actionClip(rig, names.end) !== undefined) {
    clips.play(opening.clip, fade, Math.max(1, opening.clip.duration / SPIN_CLIPS.gather), true, true);
    return { sequence: startClipSpin(rig.root, names), sweep: null, action: clips.current() };
  }
  const entry: ActionClip | undefined = actionClip(rig, animation);
  if (entry === undefined) return { sequence: null, sweep: null, action: null };
  const sweep: ActionClip | null = names?.sweepFraction === undefined ? null : { clip: entry.clip, impactTime: entry.clip.duration * names.sweepFraction };
  clips.play(entry.clip, fade, 0, true, true);
  const action: AnimationAction = clips.current();
  action.time = sweep !== null ? sweepTime(sweep.impactTime, sweep.clip.duration, pose.turn)
    : entry.impactTime > 0 ? entry.impactTime : entry.clip.duration * fraction;
  return { sequence: null, sweep, action };
}

export function continueSpin(rig: RigInstance, clips: ClipPlayer, playback: SpinPlayback, pose: SpinPose): AnimationAction | null {
  const { sequence, action, sweep } = playback;
  let started: AnimationAction | null = null;
  if (loopDue(sequence, clips.current()) && clips.current() === action) {
    const looping: ActionClip | undefined = actionClip(rig, sequence.clips.loop);
    if (looping !== undefined) {
      clips.play(looping.clip, SPIN_CLIPS.loopFade, 1, false, true);
      sequence.loop = started = clips.current();
    }
  }
  const cycled: AnimationAction | null = sequence === null ? action : sequence.loop;
  if (cycled !== null && cycled === clips.current()) {
    if (sweep !== null) cycled.time = sweepTime(sweep.impactTime, sweep.clip.duration, pose.turn);
    else if (pose.cycle !== null) cycled.time = pose.cycle * cycled.getClip().duration;
  }
  return started;
}

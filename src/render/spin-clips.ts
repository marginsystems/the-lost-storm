import type { AnimationAction, Object3D } from 'three';
import { findNode, type ActionClip, type RigInstance } from './character-loader.ts';
import { actionClip } from './actor-clips.ts';
import type { ClipPlayer } from './clip-player.ts';
import type { SpinPose } from './spin-view.ts';
import type { SpinClips } from './spin-style.ts';

export const SPIN_CLIPS = {
  loopFade: 0.08,
  longestBlend: 0.27,
  entryShare: 0.25,
  settle: 0.001,
  gather: 0.31,
  recover: 0.52,
  standard: 0.46,
  overlap: 0.14,
  plant: 0.2,
} as const;

export function spinBlend(duration: number, targetDuration: number, minimum: number): number {
  return Math.min(SPIN_CLIPS.longestBlend, Math.max(minimum, duration - targetDuration));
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
    const prepare: number = Math.min(fade, opening.clip.duration * SPIN_CLIPS.entryShare);
    clips.play(opening.clip, prepare, Math.max(1, opening.clip.duration / SPIN_CLIPS.gather), true, true);
    return { sequence: startClipSpin(rig.root, names), action: clips.current() };
  }
  const entry: ActionClip | undefined = actionClip(rig, animation);
  if (entry === undefined) return { sequence: null, action: null };
  clips.play(entry.clip, fade, 0, true, true);
  const action: AnimationAction = clips.current();
  action.time = entry.impactTime > 0 ? entry.impactTime : entry.clip.duration * fraction;
  return { sequence: null, action };
}

export function continueSpin(rig: RigInstance, clips: ClipPlayer, playback: SpinPlayback, pose: SpinPose): AnimationAction | null {
  const { sequence, action } = playback;
  let started: AnimationAction | null = null;
  if (loopDue(sequence, clips.current()) && clips.current() === action) {
    const looping: ActionClip | undefined = actionClip(rig, sequence.clips.loop);
    if (looping !== undefined) {
      const blend: number = spinBlend(clips.current().getClip().duration, SPIN_CLIPS.gather, SPIN_CLIPS.loopFade);
      clips.play(looping.clip, blend, 1, false, true);
      sequence.loop = started = clips.current();
    }
  }
  const cycled: AnimationAction | null = sequence === null ? action : sequence.loop;
  if (cycled !== null && cycled === clips.current() && pose.cycle !== null) {
    cycled.timeScale = 0;
    cycled.time = pose.cycle * cycled.getClip().duration;
  }
  return started;
}

export function endSpin(rig: RigInstance, clips: ClipPlayer, playback: SpinPlayback | null, fade: number): number | null {
  const sequence: ClipSpin | null = playback?.sequence ?? null;
  if (sequence === null) return null;
  const ending: ActionClip | undefined = actionClip(rig, sequence.clips.end);
  if (ending === undefined) return null;
  const early: boolean = sequence.loop === null;
  const duration: number = ending.clip.duration;
  const transfer: boolean = sequence.clips.weightTransfer === true;
  const recover: number = transfer ? SPIN_CLIPS.recover : SPIN_CLIPS.standard;
  const blend: number = spinBlend(duration, recover, early ? SPIN_CLIPS.plant : fade);
  if (early) clips.current().timeScale = 0;
  const speed: number = duration / recover;
  clips.play(ending.clip, blend, transfer ? speed : Math.max(1, speed), true, true);
  return transfer ? recover - SPIN_CLIPS.overlap : Math.min(duration, SPIN_CLIPS.plant);
}

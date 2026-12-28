import type { AnimationAction, AnimationClip } from 'three';
import { LoopOnce, LoopRepeat } from 'three';
import type { AnimationBank } from './animation-bank.ts';
import { animationBank, closeRate } from './animation-bank.ts';
import type { GaitClip, RigInstance } from './character-loader.ts';
import { updateRigAnimation } from './character-loader.ts';
import { easeInOut, impactScale, motionBlend, type MotionBlend } from './motion-blend.ts';
import type { StrikeClock } from './strike-pace.ts';

export interface FollowThrough {
  readonly duration: number;
  readonly rate: number;
  left: number;
  readonly speed: number;
  readonly bias?: number;
  readonly lead?: number;
  readonly clock?: StrikeClock;
  recovered?: number;
}

export interface Resume {
  readonly action: AnimationAction;
  readonly time: number;
  readonly speed: number;
  readonly follow: FollowThrough | null;
}

export interface ClipPlayer {
  current(): AnimationAction;
  stride(stand: AnimationClip, weight: number): void;
  recover(stand: AnimationClip, from: number, share: number): void;
  play(clip: AnimationClip, fade: number, speed: number, once: boolean, restart: boolean, keepPhase?: boolean): void;
  resume(back: Resume, fade: number): void;
  followWith(through: FollowThrough): void;
  following(): FollowThrough | null;
  onBeat(beat: number): void;
  advance(step: number | null): void;
  take(dt: number, seen: boolean, arcLeft?: number): number | null;
  drop(): void;
  freeze(on: boolean): void;
}

export function createClipPlayer(rig: RigInstance, first: AnimationClip, beforeSwitch: () => void, stood: number = 0): ClipPlayer {
  let current: AnimationAction = rig.mixer.clipAction(first);
  let follow: FollowThrough | null = null;
  const blend: MotionBlend = motionBlend(current);
  const bank: AnimationBank = animationBank();
  const strides: Set<AnimationAction> = new Set<AnimationAction>();
  let support: AnimationAction | null = null;
  let frozen: boolean = false;
  current.timeScale = rig.def.idleRate;
  current.play();
  current.time = stood * first.duration;

  const advanceStrike = (swing: FollowThrough, step: number): void => {
    const { clock, duration, speed } = swing;
    const interval: number = Math.min(step, swing.left);
    if (interval > 0) {
      if (clock === undefined) current.timeScale = swing.rate * impactScale(swing.left, duration, interval, swing.bias, swing.lead);
      else {
        const phase: number = 1 - (swing.left - interval) / duration;
        const amount: number = phase * impactScale(duration, duration, phase * duration, swing.bias, swing.lead);
        current.timeScale = Math.max(0, clock.approach(amount) - current.time) / interval;
      }
      updateRigAnimation(rig, interval);
      swing.left -= interval;
      if (swing.left > 0) return;
    }
    const remaining: number = step - interval;
    if (clock === undefined || clock.tail <= 0) {
      current.timeScale = speed;
      follow = null;
      if (remaining > 0) updateRigAnimation(rig, remaining);
      return;
    }
    if (remaining <= 0) return;
    swing.recovered = (swing.recovered ?? 0) + remaining;
    const progress: number = Math.min(1, swing.recovered * speed / clock.tail);
    current.timeScale = Math.max(0, clock.recover(progress) - current.time) / remaining;
    updateRigAnimation(rig, remaining);
    if (progress >= 1) {
      current.timeScale = 0;
      follow = null;
    }
  };

  const advancePose = (step: number | null): void => {
    if (step !== null && !frozen) blend.advance(step);
    if (follow !== null && step !== null && step > 0 && !frozen) advanceStrike(follow, step);
    else updateRigAnimation(rig, frozen ? null : step);
  };

  const payOwed = (): void => {
    const owed: number = bank.owe();
    advancePose(owed > 0 ? owed : null);
  };

  const matchStride = (): void => {
    if (strides.size === 0) return;
    const duration: number = current.getClip().duration;
    for (const stride of strides) {
      if (!stride.isRunning() || duration <= 0 || stride === current) strides.delete(stride);
      else stride.timeScale = current.timeScale * stride.getClip().duration / duration;
    }
  };

  const play = (clip: AnimationClip, fade: number, speed: number, once: boolean, restart: boolean, keepPhase: boolean = false): void => {
    const next: AnimationAction = rig.mixer.clipAction(clip);
    const previous: AnimationAction = current;
    if (next === previous && !restart && (next.timeScale === speed || (bank.owing() && closeRate(next.timeScale, speed)))) return;
    beforeSwitch();
    payOwed();
    if (next === previous && !restart) {
      next.timeScale = speed;
      matchStride();
      return;
    }
    follow = null;
    if (keepPhase) strides.add(previous);
    else strides.clear();
    const ownTime: number = clip === first || (!once && !restart) ? stood * clip.duration : 0;
    let strideTime: number = ownTime;
    if (!restart && !keepPhase) {
      if (next.isRunning()) strideTime = next.time;
      else if (!once && support !== null && support.getClip().duration > 0
        && (rig.clips.gaits.some((gait: GaitClip): boolean => gait.clip === clip) || rig.stance()?.run === clip)) {
        strideTime = support.time / support.getClip().duration * clip.duration;
      }
    }
    if (!once) support = null;
    blend.enter(next, fade, restart);
    next.reset();
    next.time = strideTime;
    const previousDuration: number = previous.getClip().duration;
    if (keepPhase && previousDuration > 0) next.time = (previous.time / previousDuration) * clip.duration;
    next.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.timeScale = speed;
    next.play();
    current = next;
    matchStride();
  };

  return {
    current: (): AnimationAction => current,
    recover(stand: AnimationClip, from: number, share: number): void {
      const length: number = current.getClip().duration;
      if (follow !== null || length <= 0 || current.time <= length * from || from >= 1) return;
      const weight: number = share * easeInOut((current.time / length - from) / (1 - from));
      blend.stride(rig.mixer.clipAction(stand), 1 - weight);
    },
    stride(stand: AnimationClip, weight: number): void {
      support = current;
      blend.stride(rig.mixer.clipAction(stand), weight);
    },
    play,
    resume(back: Resume, fade: number): void {
      payOwed();
      strides.clear();
      const next: AnimationAction = back.action;
      blend.enter(next, fade, true);
      next.reset();
      next.setLoop(LoopOnce, 1);
      next.clampWhenFinished = true;
      next.time = back.time;
      next.timeScale = back.speed;
      next.play();
      current = next;
      follow = back.follow === null ? null : { ...back.follow };
    },
    followWith(through: FollowThrough): void {
      follow = through;
    },
    following: (): FollowThrough | null => follow === null ? null : { ...follow },
    onBeat(beat: number): void {
      const length: number = current.getClip().duration;
      if (length > 0) current.time = ((beat % length) + length) % length;
    },
    advance: advancePose,
    take(dt: number, seen: boolean, arcLeft?: number): number | null {
      if (arcLeft === undefined || follow === null) return bank.take(dt, seen);
      const pending: number = bank.owe();
      const elapsed: number = pending >= follow.left ? pending + dt : Math.max(pending, follow.left - arcLeft);
      return bank.take(elapsed, seen);
    },
    drop(): void {
      support = null;
      bank.drop();
    },
    freeze(on: boolean): void {
      frozen = on;
      current.paused = on;
    },
  };
}

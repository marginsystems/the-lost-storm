import type { AnimationClip } from 'three';
import type { RestClipSet, RestMoment, StrikeClip } from './character-library.ts';
import type { ActionClip, GaitClip, RigInstance } from './character-loader.ts';
import type { BodyState } from './locomotion.ts';
import { clipsFor } from './locomotion.ts';

export const ACTOR_CLIPS = { firstTurns: 12 } as const;

export type Chance = () => number;

function oneOf(clips: readonly AnimationClip[], chance: Chance): AnimationClip | null {
  return clips[Math.min(clips.length - 1, Math.floor(chance() * clips.length))] ?? null;
}

export function idleClip(rig: RigInstance): AnimationClip {
  return rig.stance()?.idle ?? rig.clips.idle;
}

export function restSet(rig: Pick<RigInstance, 'clips' | 'stance'>): RestClipSet | undefined {
  return (rig.stance() ?? rig.clips).rest;
}

export function standingClip(rig: RigInstance, clip: AnimationClip): boolean {
  const rest: RestClipSet | undefined = restSet(rig);
  return clip === idleClip(rig) || (rest !== undefined && (clip === rest.enter || clip === rest.loop || rest.moments.some((moment: RestMoment): boolean => moment.clip === clip)));
}

export function gaitClip(rig: RigInstance, gait: GaitClip): AnimationClip {
  return gait.clip === rig.clips.run ? rig.stance()?.run ?? gait.clip : gait.clip;
}

export function bodyClip(rig: RigInstance, state: BodyState, chance: Chance): AnimationClip {
  const choices: readonly AnimationClip[] = clipsFor(state, { idle: idleClip(rig), gaits: rig.clips.gaits.map((gait: GaitClip): AnimationClip => gaitClip(rig, gait)), hit: rig.clips.hit, death: rig.clips.death, rise: rig.clips.rise, action: null });
  return oneOf(choices, chance) ?? idleClip(rig);
}

type Acting = Pick<RigInstance, 'clips' | 'stance'>;

const turns: WeakMap<Acting, number> = new WeakMap<Acting, number>();

export function actionClip(rig: Acting, animation: string): StrikeClip | undefined {
  const entry: ActionClip | undefined = rig.stance()?.actions.get(animation) ?? rig.clips.actions.get(animation);
  if (entry?.others === undefined) return entry;
  const strikes: readonly StrikeClip[] = [entry, ...entry.others];
  return strikes[(turns.get(rig) ?? 0) % strikes.length];
}

export function nextActionClip(rig: Acting, animation: string, chance: Chance = Math.random): StrikeClip | undefined {
  const last: number | undefined = turns.get(rig);
  turns.set(rig, last === undefined ? Math.floor(chance() * ACTOR_CLIPS.firstTurns) : last + 1);
  return actionClip(rig, animation);
}

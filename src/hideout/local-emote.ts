import type { AnimationClip } from 'three';
import { gestureOf } from '../../sim/content/gestures.ts';
import type { LoadedRig } from '../render/character-library.ts';
import type { GestureClips } from '../render/gesture-clips.ts';
import type { ActiveEmote } from './emote-bar.ts';

export type PlayEmote = (once: AnimationClip | null, hold: AnimationClip | null) => void;
export type LocalEmote = (rig: LoadedRig | undefined, active: ActiveEmote | null) => void;

export function localEmote(gestures: GestureClips, play: PlayEmote): LocalEmote {
  let performed: ActiveEmote | null = null;
  let body: LoadedRig | undefined;
  return (rig: LoadedRig | undefined, active: ActiveEmote | null): void => {
    if (active === performed && rig === body) return;
    if (active === null || rig === undefined || rig !== body) {
      if (performed !== null) play(null, null);
      performed = null;
      body = rig;
    }
    if (rig === undefined || active === null) return;
    const gesture = gestureOf(active.id);
    if (gesture === null) return;
    gestures.want(rig);
    const clip: AnimationClip | null = gestures.clip(rig, gesture.clip);
    if (clip === null) {
      if (performed !== null) play(null, null);
      performed = null;
      return;
    }
    const once: boolean = gesture.plays === 'once';
    play(once ? clip : null, once ? null : clip);
    performed = active;
  };
}

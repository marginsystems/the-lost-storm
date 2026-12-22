import { LoopOnce, type AnimationAction, type AnimationClip } from 'three';
import { key, t } from '../../sim/text/translate.ts';
import type { LoadedRig, RigInstance } from '../render/character-loader.ts';
import type { GestureClips } from '../render/gesture-clips.ts';

const PREVIEWS = [
  { clip: 'High_Wave', label: key('Wave') },
  { clip: 'Court_Bow', label: key('Take a bow') },
  { clip: 'Festival_Step', label: key('Dance') },
] as const;

const PREVIEW = { fade: 0.24, timeout: 6, dance: 'Festival_Step' } as const;

export const LOBBY_CLIPS: readonly string[] = PREVIEWS.map(({ clip }): string => clip);

export interface LobbyEmotes {
  mount(root: HTMLElement): void;
  dress(rig: RigInstance, loaded: LoadedRig, idle: AnimationClip, held: readonly string[]): void;
  resting(): number;
  step(dt: number): void;
  reset(): void;
}

interface Subject {
  readonly rig: RigInstance;
  readonly loaded: LoadedRig;
  readonly idle: AnimationAction;
  readonly held: readonly string[];
}

export function createLobbyEmotes(clips: GestureClips): LobbyEmotes {
  const bar: HTMLDivElement = document.createElement('div');
  bar.className = 'lobby-emotes';
  let subject: Subject | null = null;
  let selected: string | null = null;
  let action: AnimationAction | null = null;
  let elapsed: number = 0;
  let weight: number = 0;
  let fading: boolean = false;
  const buttons: Map<string, HTMLButtonElement> = new Map();
  const select = (name: string | null): void => {
    selected = name;
    elapsed = 0;
    for (const [clip, button] of buttons) button.setAttribute('aria-pressed', String(name === clip));
  };
  for (const { clip, label } of PREVIEWS) {
    const button: HTMLButtonElement = document.createElement('button');
    button.type = 'button';
    button.className = 'lobby-link';
    button.textContent = t(label);
    button.addEventListener('click', (): void => {
      if (subject === null) return;
      select(selected === clip ? null : clip);
      if (selected !== null) clips.want(subject.loaded);
      else if (action === null) subject.rig.setGear(subject.held);
    });
    buttons.set(clip, button);
    bar.append(button);
  }
  const reset = (): void => {
    select(null);
    action?.stop();
    action = null;
    weight = 0;
    subject?.idle.setEffectiveWeight(1);
    if (subject !== null) subject.rig.setGear(subject.held);
  };
  return {
    mount(root: HTMLElement): void {
      root.append(bar);
    },
    dress(rig: RigInstance, loaded: LoadedRig, idle: AnimationClip, held: readonly string[]): void {
      if (subject !== null && subject.rig !== rig) {
        action = null;
        weight = 0;
        fading = false;
      }
      subject = { rig, loaded, idle: rig.mixer.clipAction(idle), held };
      bar.hidden = loaded.def.gestureSet === undefined && loaded.def.clipFolder === '';
      select(null);
    },
    reset,
    resting: (): number => subject?.idle.getEffectiveWeight() ?? 1,
    step(dt: number): void {
      if (dt <= 0 || subject === null || (selected === null && action === null)) return;
      const { rig, idle, loaded, held } = subject;
      if (action === null && selected !== null) {
        const clip: AnimationClip | null = clips.clip(loaded, selected);
        if (clip === null) {
          elapsed += dt;
          if (elapsed >= PREVIEW.timeout) select(null);
          return;
        }
        rig.setGear([]);
        fading = false;
        action = rig.mixer.clipAction(clip).reset().play();
        if (selected !== PREVIEW.dance) {
          action.setLoop(LoopOnce, 1);
          action.clampWhenFinished = true;
        }
      }
      if (action === null) return;
      const clip: AnimationClip = action.getClip();
      if (!fading && selected !== PREVIEW.dance && action.time >= clip.duration - PREVIEW.fade) {
        if (selected === clip.name) select(null);
        fading = true;
      }
      if (selected !== clip.name) fading = true;
      weight = Math.max(0, Math.min(1, weight + (fading ? -dt : dt) / PREVIEW.fade));
      const eased: number = weight * weight * (3 - 2 * weight);
      idle.setEffectiveWeight(1 - eased);
      action.setEffectiveWeight(eased);
      if (weight === 0) {
        action.stop();
        action = null;
        if (selected === null || clips.clip(loaded, selected) === null) rig.setGear(held);
      }
    },
  };
}

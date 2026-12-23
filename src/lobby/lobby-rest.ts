import type { AnimationAction, AnimationClip, AnimationMixer } from 'three';
import { LoopOnce, LoopRepeat } from 'three';
import type { Chance } from '../render/actor-clips.ts';
import type { RigInstance } from '../render/character-loader.ts';
import type { RestClipSet } from '../render/character-library.ts';
import { easeInOut } from '../render/motion-blend.ts';
import type { RestCue, StandRest } from '../render/stand-rest.ts';
import { createStandRest, STAND_REST } from '../render/stand-rest.ts';

interface Layer {
  readonly action: AnimationAction;
  weight: number;
}

export interface LobbyStanding {
  readonly idle: AnimationClip;
  readonly rest: RestClipSet | undefined;
}

export interface LobbyRest {
  readonly interrupted: boolean;
  cut(standing: LobbyStanding): void;
  turnTo(standing: LobbyStanding): void;
  solo(clip: AnimationClip): void;
  show(): void;
  step(dt: number, share: number, still: boolean): void;
}

function idleCue(idle: AnimationClip): RestCue {
  return { clip: idle, fade: STAND_REST.loopFade, once: false };
}

export function createLobbyRest(rig: Pick<RigInstance, 'mixer' | 'holding'>, chance: Chance): LobbyRest {
  const mixer: AnimationMixer = rig.mixer;
  const rest: StandRest = createStandRest(chance, true);
  let standing: LobbyStanding | null = null;
  let layers: Layer[] = [];
  let target: Layer | null = null;
  let fade: number = 0;
  let share: number = 1;

  const show = (): void => {
    const total: number = layers.reduce((sum: number, layer: Layer): number => sum + easeInOut(layer.weight), 0);
    for (const layer of layers) layer.action.setEffectiveWeight(total > 0 ? (share * easeInOut(layer.weight)) / total : 0);
  };

  const enter = (cue: RestCue): void => {
    const action: AnimationAction = mixer.clipAction(cue.clip);
    if (target?.action === action) return;
    fade = cue.fade;
    const known: Layer | undefined = layers.find((layer: Layer): boolean => layer.action === action);
    if (known !== undefined) {
      target = known;
      return;
    }
    action.reset().setLoop(cue.once ? LoopOnce : LoopRepeat, cue.once ? 1 : Infinity);
    action.clampWhenFinished = cue.once;
    target = { action: action.play(), weight: layers.length === 0 ? 1 : 0 };
    layers.push(target);
  };

  const step = (dt: number, asked: number, still: boolean): void => {
    if (standing === null) return;
    share = asked;
    enter(rest.step(dt, { set: standing.rest, holding: rig.holding, still: still || asked < 1 }) ?? idleCue(standing.idle));
    const moved: number = fade > 0 ? dt / fade : 1;
    for (const layer of layers) layer.weight = Math.min(1, Math.max(0, layer.weight + (layer === target ? moved : -moved)));
    for (const layer of layers) if (layer !== target && layer.weight === 0) layer.action.stop();
    layers = layers.filter((layer: Layer): boolean => layer === target || layer.weight > 0);
    show();
  };

  return {
    get interrupted(): boolean {
      return standing === null || share < 1;
    },
    cut(next: LobbyStanding): void {
      mixer.stopAllAction();
      rest.reset();
      standing = next;
      layers = [];
      target = null;
      share = 1;
      enter(idleCue(next.idle));
      show();
    },
    turnTo(next: LobbyStanding): void {
      if (standing?.idle === next.idle && standing.rest === next.rest) return;
      standing = next;
      enter(idleCue(next.idle));
      show();
    },
    solo(clip: AnimationClip): void {
      if (!layers.some((layer: Layer): boolean => layer.action.getClip() === clip)) return;
      for (const layer of layers) layer.action.setEffectiveWeight(layer.action.getClip() === clip ? 1 : 0);
    },
    show,
    step,
  };
}

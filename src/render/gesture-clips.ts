import type { LoadedModel } from './loaded-model.ts';
import type { AnimationClip } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clipUrl } from '../../sim/content/clips.ts';
import { gestureClips } from '../../sim/content/gestures.ts';
import type { LoadedRig } from './character-library.ts';
import { loadKeptModel } from './character-library.ts';
import { fitClip } from './clip-fit.ts';
import type { TurnGate } from './paced-work.ts';

export type FetchClip = (rig: LoadedRig, clip: string) => Promise<AnimationClip>;

export interface GestureClips {
  want(rig: LoadedRig): void;
  clip(rig: LoadedRig, name: string): AnimationClip | null;
}

const RETRY = { firstMs: 1000, maxMs: 60000 } as const;

type Slot = { readonly kind: 'loading' } | { readonly kind: 'failed'; readonly retryAt: number; readonly delayMs: number } | { readonly kind: 'ready'; readonly clip: AnimationClip };

export function createGestureClips(fetch: FetchClip, names: readonly string[] = gestureClips(), clock: () => number = Date.now): GestureClips {
  const byRig: WeakMap<LoadedRig, Map<string, Slot>> = new WeakMap<LoadedRig, Map<string, Slot>>();
  const slotsOf = (rig: LoadedRig): Map<string, Slot> => {
    const found: Map<string, Slot> | undefined = byRig.get(rig);
    if (found !== undefined) return found;
    const made: Map<string, Slot> = new Map<string, Slot>();
    byRig.set(rig, made);
    return made;
  };
  const load = async (rig: LoadedRig, name: string, slots: Map<string, Slot>, delayMs: number): Promise<void> => {
    slots.set(name, { kind: 'loading' });
    try {
      slots.set(name, { kind: 'ready', clip: await fetch(rig, name) });
    } catch {
      slots.set(name, { kind: 'failed', retryAt: clock() + delayMs, delayMs });
    }
  };
  return {
    want(rig: LoadedRig): void {
      const set = rig.def.gestureSet;
      if (set === undefined && rig.def.clipFolder === '') return;
      const slots: Map<string, Slot> = slotsOf(rig);
      for (const name of names) {
        if (set !== undefined && !set.clips.includes(name)) continue;
        const slot: Slot | undefined = slots.get(name);
        if (slot === undefined) void load(rig, name, slots, RETRY.firstMs);
        else if (slot.kind === 'failed' && clock() >= slot.retryAt) void load(rig, name, slots, Math.min(slot.delayMs * 2, RETRY.maxMs));
      }
    },
    clip(rig: LoadedRig, name: string): AnimationClip | null {
      const slot: Slot | undefined = byRig.get(rig)?.get(name);
      return slot?.kind === 'ready' ? slot.clip : null;
    },
  };
}

export function fetchGestureClip(loader: GLTFLoader, gate: TurnGate): FetchClip {
  return async (rig: LoadedRig, name: string): Promise<AnimationClip> => {
    const path: string = rig.def.gestureSet !== undefined ? `${rig.def.gestureSet.folder}/${name}.glb` : clipUrl(rig.def, name);
    const gltf: LoadedModel = await loadKeptModel(loader, path, gate);
    const clip: AnimationClip | undefined = gltf.animations.find((entry: AnimationClip): boolean => entry.name === name);
    if (clip === undefined) throw new Error(`Gesture clip "${name}" is not in ${path}`);
    return fitClip(clip, gltf.scene, rig.template);
  };
}

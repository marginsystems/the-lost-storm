import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group } from 'three';
import { must } from '../../test/support.ts';
import { settle } from '../../test/backend-support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import type { LoadedRig } from '../render/character-library.ts';
import type { GestureClips } from '../render/gesture-clips.ts';
import { createGestureClips } from '../render/gesture-clips.ts';
import { EMOTE_BAR, NO_EMOTE, pickEmote, stepEmote } from './emote-bar.ts';
import { localEmote } from './local-emote.ts';

const content: Content = loadContent();

function rigOf(id: string): LoadedRig {
  const def: RigDef = must(content.rigs.get(id), id);
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  return { def, template: new Group(), clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
}

void test('a festival dance loops until cancelled and a bow or wave plays once', (): void => {
  const dance = pickEmote(NO_EMOTE, 'festival_step', 0);
  assert.equal(dance.active?.id, 'festival_step');
  assert.equal(stepEmote(dance, 9000, false, false), dance);
  assert.equal(pickEmote(dance, 'festival_step', 9100), NO_EMOTE);
  for (const id of ['court_bow', 'high_wave', 'storm_salute', 'victory_cheer']) {
    const once = pickEmote(dance, id, 100);
    assert.equal(once.active?.id, id);
    assert.equal(stepEmote(once, 100 + EMOTE_BAR.onceMs, false, false), NO_EMOTE);
  }
});

void test('the mage loads her own gestures even though locomotion is embedded in her rig', async (): Promise<void> => {
  const mage: LoadedRig = rigOf('hero_mage');
  const clips: GestureClips = createGestureClips((_rig: LoadedRig, name: string): Promise<AnimationClip> => Promise.resolve(new AnimationClip(name, 2, [])));
  clips.want(mage);
  await settle();
  for (const name of ['Storm_Salute', 'Victory_Cheer', 'Court_Bow', 'Festival_Step', 'High_Wave', 'Yes', 'Idle_No_Loop', 'Idle_Rail_Call']) assert.equal(clips.clip(mage, name)?.name, name);
  assert.equal(clips.clip(mage, 'Sitting_Enter'), null);
});

void test('the local actor starts once when a clip arrives and stops when the gesture clears', async (): Promise<void> => {
  const rig: LoadedRig = rigOf('hero_mage');
  const clips: GestureClips = createGestureClips((_rig: LoadedRig, name: string): Promise<AnimationClip> => Promise.resolve(new AnimationClip(name, 2, [])));
  const events: string[] = [];
  const perform = localEmote(clips, (once: AnimationClip | null, hold: AnimationClip | null): void => {
    events.push(once?.name ?? hold?.name ?? 'stop');
  });
  const dance = pickEmote(NO_EMOTE, 'festival_step', 0);
  perform(rig, dance.active);
  assert.deepEqual(events, []);
  await settle();
  perform(rig, dance.active);
  perform(rig, dance.active);
  perform(rig, pickEmote(dance, 'high_wave', 4000).active);
  perform(rig, null);
  perform(rig, null);
  assert.deepEqual(events, ['Festival_Step', 'High_Wave', 'stop']);
});

void test('switching to an unavailable clip stops the previous dance once and retries on arrival', (): void => {
  const rig: LoadedRig = rigOf('hero_mage');
  const events: string[] = [];
  let ready: boolean = false;
  const perform = localEmote({
    want(): void {},
    clip(_rig: LoadedRig, name: string): AnimationClip | null {
      return ready || name === 'Festival_Step' ? new AnimationClip(name, 1, []) : null;
    },
  }, (once: AnimationClip | null, hold: AnimationClip | null): void => {
    events.push(once?.name ?? hold?.name ?? 'stop');
  });
  const dance = pickEmote(NO_EMOTE, 'festival_step', 0);
  const wave = pickEmote(dance, 'high_wave', 4000);
  perform(rig, dance.active);
  perform(rig, wave.active);
  perform(rig, wave.active);
  assert.deepEqual(events, ['Festival_Step', 'stop']);
  ready = true;
  perform(rig, wave.active);
  assert.deepEqual(events, ['Festival_Step', 'stop', 'High_Wave']);
});

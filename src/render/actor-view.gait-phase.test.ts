import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AnimationAction } from 'three';
import { AnimationClip, Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef, RigGait } from '../../sim/content/types.ts';
import { HERO } from '../../sim/hero.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { createActorView } from './actor-view.ts';
import type { CharacterLibrary, GaitClip, LoadedRig, RigClipSet } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';

const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: 10, seen: true };

void test('hero walk and jog keep the same foot cycle when switching at speed', (): void => {
  const content: Content = loadContent();
  const def: RigDef = must(content.rigs.get(content.player.hero.rig), 'hero rig');
  const gaits: GaitClip[] = def.gaits.map((gait: RigGait, index: number): GaitClip => ({ clip: new AnimationClip(gait.clip, index === 0 ? 1.333 : 0.933, []), groundSpeed: gait.groundSpeed }));
  const walk: AnimationClip = must(gaits[0], 'walk').clip;
  const jog: AnimationClip = must(gaits[1], 'jog').clip;
  const clips: RigClipSet = { idle: new AnimationClip('idle', 1, []), run: jog, gaits, hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template: new Group(), clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables: new Map() };
  const view: ActorView = createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), HERO.size, 0);
  const stride: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'stride', gait: 1, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
  view.sync(0.7, stride, SYNC);
  const walked: number = must(view.rig.mixer.existingAction(walk), 'walking').time / walk.duration;
  assert.ok(walked > 0.4);
  view.sync(0, { ...stride, gait: 7 }, SYNC);
  const jogging: AnimationAction = must(view.rig.mixer.existingAction(jog), 'jogging');
  assert.ok(Math.abs(jogging.time / jog.duration - walked) < 1e-8);
  view.sync(0.16, { ...stride, motion: 'still', gait: 0 }, SYNC);
  view.sync(0, { ...stride, gait: 7 }, SYNC);
  assert.equal(jogging.time, 0);
  view.dispose();
});

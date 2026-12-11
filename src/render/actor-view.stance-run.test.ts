import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { AttachmentDef, Content, RigDef, RigGait } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { createActorView } from './actor-view.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { instantiateRig } from './character-loader.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet, StanceClipSet } from './character-loader.ts';

const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: 10, seen: true };
const STRIDE: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'stride', gait: 7, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
const EPSILON: number = 1e-8;

void test('swapping held weapons switches the run pose at the same point in the stride', (): void => {
  const content: Content = loadContent();
  const def: RigDef = must(content.rigs.get('hero_mage'), 'Woman rig');
  const bow: AttachmentDef = must(content.attachments.get('reed_crossbow'), 'crossbow attachment');
  const blade: AttachmentDef = must(content.attachments.get('greatsword'), 'greatsword attachment');
  const runDef: RigGait = must(def.gaits[0], 'run gait');
  const template: Group = new Group();
  const hand: Bone = new Bone();
  hand.name = must(def.sockets[blade.socket], 'right hand seat').bone;
  template.add(hand);
  const run: AnimationClip = new AnimationClip(runDef.clip, 1, []);
  const bowRun: AnimationClip = new AnimationClip(must(def.clips.stances['crossbow']?.run, 'crossbow run'), 0.75, []);
  const stance: StanceClipSet = { idle: new AnimationClip('crossbow idle', 1, []), run: bowRun, actions: new Map() };
  const clips: RigClipSet = {
    idle: new AnimationClip('idle', 1, []), run, gaits: [{ clip: run, groundSpeed: runDef.groundSpeed }],
    hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map([['crossbow', stance]]),
  };
  const loaded: LoadedRig = { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = {
    rigs: new Map([[def.id, loaded]]), wearables: new Map(),
    attachments: new Map([[blade.id, { def: blade, template: new Group() }], [bow.id, { def: bow, template: new Group() }]]),
  };
  const view: ActorView = createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, 0);
  const phase = (clip: AnimationClip): number => must(view.rig.mixer.existingAction(clip), clip.name).time / clip.duration;
  view.rig.setGear([blade.id]);
  view.sync(0.24, STRIDE, SYNC);
  const bladePhase: number = phase(run);
  assert.ok(bladePhase > 0);
  view.rig.setGear([bow.id]);
  view.sync(0, STRIDE, SYNC);
  assert.ok(Math.abs(phase(bowRun) - bladePhase) < EPSILON);
  view.sync(0.12, STRIDE, SYNC);
  const bowPhase: number = phase(bowRun);
  view.rig.setGear([blade.id]);
  view.sync(0, STRIDE, SYNC);
  assert.ok(Math.abs(phase(run) - bowPhase) < EPSILON);
  view.dispose();
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group, Object3D } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { AttachmentDef, Content, RigDef } from '../../sim/content/types.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import type { RestClipSet } from './character-library.ts';
import type { CharacterLibrary, GaitClip, LoadedRig, RigClipSet } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { STAND_REST } from './stand-rest.ts';

const content: Content = loadContent();
const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: 10, seen: true };
const DT: number = 1 / 60;
const RUN: number = 5;

interface Body {
  readonly view: ActorView;
  readonly idle: AnimationClip;
  readonly strike: AnimationClip;
  readonly rest: RestClipSet;
  readonly weapon: AttachmentDef;
}

function body(): Body {
  const def: RigDef = must(content.rigs.get('hero_mage'), 'hero_mage');
  const gaits: GaitClip[] = def.gaits.map((gait): GaitClip => ({ clip: new AnimationClip(gait.clip, 1, []), groundSpeed: gait.groundSpeed }));
  const idle: AnimationClip = new AnimationClip('ready', 4, []);
  const strike: AnimationClip = new AnimationClip('strike', 0.5, []);
  const rest: RestClipSet = { enter: new AnimationClip('enter', 1.2, []), loop: new AnimationClip('loop', 10, []), moments: [{ clip: new AnimationClip('hair', 3, []), free: ['hand_l'] }] };
  const clips: RigClipSet = { idle, rest, run: must(gaits[0], 'gait').clip, gaits, hit: [new AnimationClip('hit', 0.4, [])], death: [], rise: null, actions: new Map([['strike', { clip: strike, impactTime: 0.2 }]]), unarmed: null, stances: new Map() };
  const template: Group = new Group();
  const hand: Object3D = new Object3D();
  const weapon: AttachmentDef = must([...content.attachments.values()].find((entry: AttachmentDef): boolean => entry.socket === 'hand_r' && entry.stance === null), 'a weapon');
  hand.name = must(def.sockets['hand_r'], 'the right hand').bone;
  template.add(hand);
  const piece: Group = new Group();
  piece.add(new Object3D());
  const loaded: LoadedRig = { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map([[weapon.id, { def: weapon, template: piece }]]), wearables: new Map() };
  const view: ActorView = createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, 0, undefined, (): number => 0);
  view.rig.setGear([weapon.id]);
  return { view, idle, strike, rest, weapon };
}

function pose(change: Partial<ActorPose> = {}): ActorPose {
  return { pos: { x: 0, z: 0 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0, ...change };
}

function weight(view: ActorView, clip: AnimationClip): number {
  const action = view.rig.mixer.existingAction(clip);
  return action === null || !action.isScheduled() ? 0 : action.getEffectiveWeight();
}

function frames(view: ActorView, seconds: number, change: Partial<ActorPose> = {}, options: SyncOptions = SYNC): void {
  for (let elapsed: number = 0; elapsed < seconds; elapsed += DT) view.sync(DT, pose(change), options);
}

const SETTLED: number = STAND_REST.calm + 1.2 + STAND_REST.loopFade;

void test('she stands ready after stopping, then eases into the resting loop', (): void => {
  const { view, idle, rest } = body();
  frames(view, STAND_REST.calm - 0.1);
  assert.equal(weight(view, idle), 1);
  frames(view, STAND_REST.enterFade / 2 + 0.1);
  assert.ok(weight(view, rest.enter) > 0 && weight(view, rest.enter) < 1);
  frames(view, SETTLED - STAND_REST.calm);
  assert.equal(weight(view, rest.loop), 1);
});

void test('an attack out of the resting stance answers at once and ends in the ready stand', (): void => {
  const { view, idle, strike, rest } = body();
  frames(view, SETTLED);
  view.startAction('strike', 0.2, 0.2);
  frames(view, ACTOR.heroBlend + DT, { busy: true });
  assert.equal(weight(view, strike), 1);
  assert.equal(weight(view, rest.loop), 0);
  frames(view, 1.5);
  assert.equal(weight(view, idle), 1);
  assert.equal(weight(view, rest.enter), 0);
});

void test('running out of a hair flick hands the pose to the run', (): void => {
  const { view, rest } = body();
  const hair: AnimationClip = must(rest.moments[0], 'the hair flick').clip;
  frames(view, SETTLED + STAND_REST.first[0] + 0.5);
  assert.equal(weight(view, hair), 1);
  frames(view, ACTOR.pushOffFade / 2, { motion: 'stride', gait: RUN });
  assert.ok(weight(view, hair) > 0 && weight(view, hair) < 1);
  frames(view, ACTOR.pushOffFade, { motion: 'stride', gait: RUN });
  assert.equal(weight(view, hair), 0);
});

void test('the weapon stays in her hand through the step in, the loop and a moment', (): void => {
  const { view, weapon } = body();
  const hand: Object3D = must(view.rig.root.getObjectByName(must(view.rig.def.sockets['hand_r'], 'the right hand').bone), 'the hand bone');
  const shown = (): boolean => {
    let visible: boolean = true;
    hand.traverse((node: Object3D): void => {
      visible = visible && node.visible;
    });
    return visible;
  };
  assert.ok(view.rig.holding(weapon.socket));
  assert.ok(hand.children.length > 0);
  for (let second: number = 0; second < SETTLED + STAND_REST.first[1] + 3; second += 1) {
    frames(view, 1);
    assert.equal(shown(), true);
  }
});

void test('a pose held in the Hideout is never replaced by the resting stance', (): void => {
  const { view, rest } = body();
  const talk: AnimationClip = new AnimationClip('talk', 3, []);
  view.gesture(null, talk, false);
  frames(view, SETTLED + 2);
  assert.equal(weight(view, talk), 1);
  assert.equal(weight(view, rest.loop), 0);
});

void test('reduced motion rests without hair flicks', (): void => {
  const { view, rest } = body();
  const hair: AnimationClip = must(rest.moments[0], 'the hair flick').clip;
  const still: SyncOptions = { ...SYNC, reducePhysiqueMotion: true };
  frames(view, SETTLED, {}, still);
  for (let elapsed: number = 0; elapsed < STAND_REST.first[1] + STAND_REST.next[1] + 5; elapsed += DT) {
    view.sync(DT, pose(), still);
    assert.equal(weight(view, hair), 0);
    assert.equal(weight(view, rest.loop), 1);
  }
});

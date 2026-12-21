import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AnimationAction } from 'three';
import { AnimationClip, Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef, RigGait } from '../../sim/content/types.ts';
import { sharedGaits } from './stride-sample.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { createActorView } from './actor-view.ts';
import type { CharacterLibrary, GaitClip, LoadedRig, RigClipSet } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';

const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: 10, seen: true };

const content: Content = loadContent();
const STEP: number = 1 / 60;
const idle: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };

function walker(id: string): ActorView {
  const def: RigDef = must(content.rigs.get(id), id);
  const attack: AnimationClip = new AnimationClip('strike', 0.8, []);
  const gaits: GaitClip[] = def.gaits.map((gait: RigGait, index: number): GaitClip => ({ clip: new AnimationClip(gait.clip, index === 0 ? 1.333 : 0.933, []), groundSpeed: gait.groundSpeed }));
  const jog: AnimationClip = must(gaits[1], 'jog').clip;
  const clips: RigClipSet = { idle: new AnimationClip('idle', 1, []), run: jog, gaits, hit: [], death: [], rise: null, actions: new Map([['strike', { clip: attack, impactTime: 0.3 }]]), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template: new Group(), clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables: new Map() };
  return createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, 0);
}

void test('shared strides require a grounded human gait set or the mage run', (): void => {
  for (const id of ['warden', 'hero_man', 'hero_mage', 'human_woman', 'unfinished_heavy', 'skeleton_caster']) assert.ok(sharedGaits(must(content.rigs.get(id), id)));
  for (const id of ['mended', 'skeleton_thrall']) assert.ok(!sharedGaits(must(content.rigs.get(id), id)));
  assert.ok(!sharedGaits({ ...must(content.rigs.get('warden'), 'warden'), lift: 1 }));
});

function trace(id: string, sharedStride: boolean): number[][] {
  const view: ActorView = walker(id);
  const options: SyncOptions = { ...SYNC, sharedStride };
  view.sync(STEP, idle, options);
  for (let i: number = 1; i <= 20; i++) view.sync(STEP, { ...idle, gait: 3, motion: 'stride', pos: { x: i / 20, z: 0 } }, options);
  assert.ok(view.startAction('strike', 0.2, 0.4));
  const action: AnimationAction = must(view.rig.mixer.existingAction(must(view.rig.clips.actions.get('strike'), 'strike').clip), 'action');
  const frames: number[][] = [];
  for (let i: number = 0; i < 60; i++) {
    view.sync(STEP, { ...idle, busy: i < 36, pos: { x: 1, z: 0 } }, options);
    if (sharedStride && i === 0) assert.ok(view.rig.root.position.x > 0.91 && view.rig.root.position.x < 0.96);
    if (!sharedStride || i >= 3) assert.equal(view.rig.root.position.x, 1);
    frames.push([action.time, action.getEffectiveWeight(), action.timeScale]);
  }
  view.dispose();
  return frames;
}

for (const id of ['warden', 'human_woman', 'unfinished_heavy']) {
  void test(id + ' eases into a stride, brakes and clears history on interruption', (): void => {
    const view: ActorView = walker(id);
    const options: SyncOptions = { ...SYNC, sharedStride: true };
    const walk: ActorPose = { ...idle, motion: 'stride', gait: 4, pos: { x: 0.06, z: 0 } };
    view.sync(STEP, idle, options);
    view.sync(STEP, walk, options);
    const start: number = view.rig.root.position.x;
    assert.ok(start > 0 && start < walk.pos.x / 2);
    view.sync(STEP, { ...idle, pos: walk.pos }, options);
    assert.ok(view.rig.root.position.x > start && view.rig.root.position.x < walk.pos.x);
    for (const cut of [{ seen: false }, { sharedStride: false }, { rise: 0.5 }, { sink: 0.1 }]) {
      view.sync(STEP, idle, { ...options, ...cut });
      assert.equal(view.rig.root.position.x, 0);
      view.sync(STEP, walk, options);
      assert.equal(view.rig.root.position.x, walk.pos.x);
    }
    view.dispose();
  });

  void test(id + ' reaches the same attack frames and recovery with either gait controller', (): void => {
    const frames: number[][] = trace(id, true);
    assert.deepEqual(frames, trace(id, false));
    assert.ok(Math.abs((frames[11]?.[0] ?? 0) - 0.3) < 0.00001);
  });
}

void test('only monsters build turn speed in pursuit and they face the strike before its short windup ends', (): void => {
  const actor: ActorPose = { ...idle, facing: Math.PI, motion: 'stride', gait: 4 };
  const view: ActorView = walker('unfinished_heavy');
  const options: SyncOptions = { ...SYNC, turnRate: 22, sharedStride: true, monsterTurn: true };
  view.sync(STEP, actor, options);
  const first: number = view.rig.root.rotation.y;
  assert.ok(first > 0 && first < 0.04);
  view.sync(STEP, { ...actor, pos: { x: 0.08, z: 0 } }, options);
  assert.ok(view.rig.root.rotation.y > first * 2);
  assert.ok(view.startAction('strike', 0.1, 0.4));
  for (let i: number = 0; i < 6; i++) view.sync(STEP, { ...idle, busy: true, facing: Math.PI }, options);
  assert.ok(Math.abs(view.rig.root.rotation.y - Math.PI) < 1e-6);
  view.dispose();
  const guide: ActorView = walker('warden');
  guide.sync(STEP, actor, { ...options, monsterTurn: false });
  assert.equal(guide.rig.root.rotation.y, 12 * STEP);
  guide.dispose();
});

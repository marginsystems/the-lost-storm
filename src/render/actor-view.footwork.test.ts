import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { ACTOR, createActorView, type ActorPose, type ActorView, type SyncOptions } from './actor-view.ts';
import { instantiateRig, type CharacterLibrary, type LoadedRig, type RigClipSet } from './character-loader.ts';

const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true, runningLean: true };
const STRIDE: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'stride', gait: 6, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
const WINDUP: ActorPose = { ...STRIDE, motion: 'still', facing: Math.PI, busy: true, gait: 0 };
const IMPACT: number = 0.4;
const walk: AnimationClip = new AnimationClip('Walk_Loop', 1.333, []);
const jog: AnimationClip = new AnimationClip('Jog_Fwd_Loop', 0.933, []);
const strike: AnimationClip = new AnimationClip('swing', 1.2, []);
const content = loadContent();

function fighter(hero: boolean): ActorView {
  const def = must(content.rigs.get(hero ? 'hero_man' : 'unfinished_heavy'), 'fighter');
  const clips: RigClipSet = {
    idle: new AnimationClip('idle', 1, []), run: jog,
    gaits: [{ clip: walk, groundSpeed: 1.14 }, { clip: jog, groundSpeed: 6 }],
    hit: [], death: [], rise: null, actions: new Map([['attack', { clip: strike, impactTime: IMPACT }]]), unarmed: null, stances: new Map(),
  };
  const loaded: LoadedRig = { def, template: new Group(), clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  const rig = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  return createActorView(rig, 1, 0, undefined, undefined, hero);
}

for (const hero of [true, false]) {
  void test((hero ? 'the hero' : 'a heavy foe') + ' reaches the impact marker at long and short windups, turning to face the hit', (): void => {
    const view: ActorView = fighter(hero);
    const options: SyncOptions = hero ? SYNC : { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true, sharedStride: true, monsterTurn: true };
    for (const windup of [0.056, 0.28, 1.6]) {
      view.face(0);
      assert.ok(view.startAction('attack', windup, 0.2, !hero));
      const clip = must(view.rig.mixer.existingAction(strike), 'swing');
      for (const amount of [0.25, 0.4, 0.3]) {
        view.sync(windup * amount, WINDUP, options);
        assert.ok(clip.time < IMPACT);
      }
      view.sync(windup * 0.05, WINDUP, options);
      assert.ok(Math.abs(clip.time - IMPACT) < 1e-6);
      assert.ok(Math.abs(clip.getEffectiveWeight() - 1) < 1e-6);
      assert.ok(Math.abs(view.rig.root.rotation.y - WINDUP.facing) < 1e-6);
      view.sync(0.05, WINDUP, options);
      assert.ok(clip.time > IMPACT);
    }
    view.dispose();
  });
}

void test('hit stop on a braced foe leaves the telegraphed strike on time and still holds its recovery', (): void => {
  const view: ActorView = fighter(false);
  assert.ok(view.startAction('attack', 0.5, 0.2, true));
  const clip = must(view.rig.mixer.existingAction(strike), 'swing');
  const options: SyncOptions = { ...SYNC, wallDt: 0.125, monsterTurn: true };
  for (const dt of [0.125, 0.003, 0.015, 0.125]) view.sync(dt, WINDUP, options);
  assert.ok(Math.abs(clip.time - IMPACT) < 1e-6);
  view.sync(0.003, WINDUP, options);
  assert.ok(clip.time > IMPACT && clip.time < IMPACT + 0.01);
  view.dispose();
});

void test('the hero brakes into a strike without jumping the lag distance and reaches the target on time', (): void => {
  for (const fps of [30, 60, 120]) {
    const view: ActorView = fighter(true);
    const dt: number = 1 / fps;
    for (let i: number = 0; i <= fps; i++) view.sync(dt, { ...STRIDE, pos: { x: 0, z: i * STRIDE.gait * dt } }, SYNC);
    const at: number = view.rig.root.position.z;
    assert.ok(at < STRIDE.gait - 0.15);
    assert.ok(view.startAction('attack', 0.2, 0.35));
    const pose: ActorPose = { ...WINDUP, facing: 0, pos: { x: 0, z: STRIDE.gait } };
    view.sync(0, pose, { ...SYNC, runningLean: false });
    assert.equal(view.rig.root.position.z, at);
    view.sync(dt, pose, { ...SYNC, runningLean: false });
    assert.ok(view.rig.root.position.z < STRIDE.gait);
    assert.ok(view.rig.root.position.z - at <= STRIDE.gait * dt);
    view.sync(0.2 - dt, pose, { ...SYNC, runningLean: false });
    assert.equal(view.rig.root.position.z, STRIDE.gait);
    view.dispose();
  }
});

void test('walk and jog share a foot phase throughout interrupted fades, even when the pace changes', (): void => {
  const view: ActorView = fighter(true);
  const options: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true };
  view.sync(0.23, { ...STRIDE, gait: 1 }, options);
  for (const gait of [5, 6, 7, 1, 1.2, 4]) {
    view.sync(0.01, { ...STRIDE, gait }, options);
    const walking = must(view.rig.mixer.existingAction(walk), 'walk');
    const jogging = must(view.rig.mixer.existingAction(jog), 'jog');
    if (walking.isRunning() && jogging.isRunning()) assert.ok(Math.abs(walking.time / walk.duration - jogging.time / jog.duration) < 1e-6);
  }
  view.dispose();
});

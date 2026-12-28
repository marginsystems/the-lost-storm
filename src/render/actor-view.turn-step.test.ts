import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigDef } from '../../sim/content/types.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import { instantiateRig } from './character-loader.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet } from './character-loader.ts';

const DT: number = 1 / 60;
const PIVOT: number = 11;
const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true, runningLean: true };
const RUN: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'stride', gait: 7, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };

interface Runner {
  readonly view: ActorView;
  readonly running: () => number;
  readonly rate: () => number;
}

function runner(): Runner {
  const def: RigDef = must(loadContent().rigs.get(MAGE_RIG), 'mage');
  const run: AnimationClip = new AnimationClip('combat_run_01', 1, []);
  const clips: RigClipSet = { idle: new AnimationClip('idle', 1, []), run, gaits: [{ clip: run, groundSpeed: 7 }], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template: new Group(), clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  const view: ActorView = createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, 0);
  for (let frame: number = 0; frame < 30; frame += 1) view.sync(DT, RUN, SYNC);
  return { view, rate: (): number => view.rig.mixer.existingAction(run)?.getEffectiveTimeScale() ?? 0, running: (): number => view.rig.mixer.existingAction(run)?.getEffectiveWeight() ?? 0 };
}

void test('turning back steps round on her feet and banks, and ends in the same upright stand', (): void => {
  const { view, running }: Runner = runner();
  for (let frame: number = 1; frame <= 15; frame += 1) view.sync(DT, { ...RUN, motion: 'still', gait: 0, facing: -frame * PIVOT * DT }, SYNC);
  assert.ok(running() > 0.4);
  assert.ok(view.rig.root.rotation.z > 0.08);
  for (let frame: number = 0; frame < 60; frame += 1) view.sync(DT, { ...RUN, motion: 'still', gait: 0, facing: -15 * PIVOT * DT }, SYNC);
  assert.equal(running(), 0);
  assert.equal(Math.abs(view.rig.root.rotation.z), 0);
  view.dispose();
});

void test('a sharp grounded turn quickens the stride slightly without stalling the run', (): void => {
  const { view, rate }: Runner = runner();
  let x: number = 0;
  let z: number = 0;
  const stride = (facing: number): void => {
    x += RUN.gait * Math.sin(facing) * DT;
    z += RUN.gait * Math.cos(facing) * DT;
    view.sync(DT, { ...RUN, pos: { x, z }, facing }, SYNC);
  };
  for (let frame: number = 1; frame <= 30; frame += 1) stride(0);
  const forward: number = rate();
  for (let frame: number = 1; frame <= 25; frame += 1) stride(frame * PIVOT * DT);
  assert.ok(Math.abs(forward - 1) < 0.01 && rate() > forward && rate() <= forward * 1.13, [forward, rate()].join(' '));
  view.dispose();
});

void test('stopping without a turn still settles straight into the stand', (): void => {
  const { view, running }: Runner = runner();
  for (let frame: number = 0; frame < 15; frame += 1) view.sync(DT, { ...RUN, motion: 'still', gait: 0 }, SYNC);
  assert.ok(running() < 0.1);
  assert.equal(Math.abs(view.rig.root.rotation.z), 0);
  view.dispose();
});

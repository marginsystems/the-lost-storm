import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { AnimationClip, Bone, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, VectorKeyframeTrack } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import type { WakePose } from './wake-pose.ts';

const DT: number = 1 / 60;
const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true };
const STAND: ActorPose = { pos: { x: 3, z: 4 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
const HEIGHT = { knee: 0.5, stand: 1, reel: 0.8 } as const;

const content: Content = loadContent();
const def: RigDef = must(content.rigs.get('unfinished_taker'), 'taker rig');

function hipsClip(name: string, from: number, to: number): AnimationClip {
  return new AnimationClip(name, 1, [new VectorKeyframeTrack('pelvis.position', [0, 1], [0, from, 0, 0, to, 0])]);
}

function kneeling(share: number): WakePose {
  return { share, standing: false, turn: 0, dip: 0, breath: 0, kneeling: true };
}

function enemy(): { readonly view: ActorView; readonly hips: Object3D } {
  const template: Group = new Group();
  const pelvis: Bone = new Bone();
  pelvis.name = 'pelvis';
  template.add(pelvis, new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
  const idle: AnimationClip = hipsClip('idle', HEIGHT.stand, HEIGHT.stand);
  const clips: RigClipSet = { idle, run: idle, gaits: [], hit: [hipsClip('hit', HEIGHT.reel, HEIGHT.reel)], death: [], rise: hipsClip('rise', HEIGHT.knee, HEIGHT.stand), actions: new Map(), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  const view: ActorView = createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, 0);
  return { view, hips: must(view.rig.root.getObjectByName('pelvis'), 'hips') };
}

function show(view: ActorView, pose: WakePose | null): void {
  view.wake(pose);
  view.sync(DT, STAND, SYNC);
}

void test('a kneeling body holds its knee, rises with its share and settles into its idle without a jump', (): void => {
  const { view, hips } = enemy();
  for (let frame: number = 0; frame < 20; frame += 1) show(view, kneeling(0));
  assert.ok(Math.abs(hips.position.y - HEIGHT.knee) < 1e-6);
  assert.equal(view.rig.root.position.y, 0);
  let last: number = hips.position.y;
  for (let share: number = 0.05; share < 1; share += 0.05) {
    show(view, kneeling(share));
    assert.ok(hips.position.y >= last - 1e-9 && hips.position.y - last < 0.04);
    last = hips.position.y;
  }
  for (let frame: number = 0; frame < 60; frame += 1) {
    show(view, null);
    assert.ok(Math.abs(hips.position.y - last) < 0.04);
    last = hips.position.y;
  }
  assert.ok(Math.abs(last - HEIGHT.stand) < 1e-3);
  view.dispose();
});

void test('a hit that lands on a kneeling body plays its reel instead of being swept away by the idle', (): void => {
  const { view, hips } = enemy();
  for (let frame: number = 0; frame < 20; frame += 1) show(view, kneeling(0));
  view.hit(new Color(0xffffff), 1, true, null);
  for (let frame: number = 0; frame < 8; frame += 1) show(view, null);
  assert.ok(Math.abs(hips.position.y - HEIGHT.reel) < 0.02);
  view.dispose();
});

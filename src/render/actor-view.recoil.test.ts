import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { AnimationClip, Bone, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Quaternion, QuaternionKeyframeTrack } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';

const DT: number = 1 / 60;
const HELD: number = DT * 0.05;
const WHITE: Color = new Color(0xffffff);
const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true };
const STAND: ActorPose = { pos: { x: 3, z: 4 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
const NOD: number = 0.3;

const content: Content = loadContent();
const def: RigDef = must(content.rigs.get(content.player.hero.rig), 'hero rig');

interface Struck {
  readonly view: ActorView;
  readonly chest: Object3D;
  readonly flashes: number[];
}

function bone(parent: Object3D, name: string): Bone {
  const child: Bone = new Bone();
  child.name = name;
  child.position.y = 0.3;
  parent.add(child);
  return child;
}

function struck(): Struck {
  const template: Group = new Group();
  bone(bone(bone(template, 'pelvis'), 'spine_03'), 'Head');
  template.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
  const nod: number[] = new Quaternion().set(Math.sin(NOD / 2), 0, 0, Math.cos(NOD / 2)).toArray();
  const idle: AnimationClip = new AnimationClip('idle', 1, [new QuaternionKeyframeTrack('spine_03.quaternion', [0, 1], [...nod, ...nod])]);
  const swing: AnimationClip = new AnimationClip('swing', 1, [new QuaternionKeyframeTrack('spine_03.quaternion', [0, 1], [...nod, ...nod])]);
  const clips: RigClipSet = { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map([['swing', { clip: swing, impactTime: 0.5 }]]), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  const rig = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  const flashes: number[] = [];
  const view: ActorView = createActorView({ ...rig, setFlash: (_color: Color, amount: number): void => void flashes.push(amount) }, 1, 0);
  return { view, chest: must(view.rig.root.getObjectByName('spine_03'), 'chest'), flashes };
}

void test('a blow moves the body on its first frame and leaves the clip pose exact once it settles', (): void => {
  const { view, chest } = struck();
  for (let frame: number = 0; frame < 10; frame += 1) view.sync(DT, STAND, SYNC);
  const clip: Quaternion = chest.quaternion.clone();
  view.hit(WHITE, 1, false, { x: 1, z: 0, strength: 1 });
  view.sync(HELD, STAND, SYNC);
  assert.ok(chest.quaternion.angleTo(clip) > 0.2);
  assert.ok(Math.abs(view.rig.root.rotation.z) > 0.05);
  for (let frame: number = 0; frame < 120; frame += 1) view.sync(DT, STAND, SYNC);
  assert.ok(chest.quaternion.angleTo(clip) < 1e-6);
  assert.ok(Math.abs(view.rig.root.rotation.z) < 1e-9);
  view.dispose();
});

void test('a swing that starts between two frames is posed from the clip, never from the bent body', (): void => {
  const { view, chest } = struck();
  for (let frame: number = 0; frame < 10; frame += 1) view.sync(DT, STAND, SYNC);
  const clip: Quaternion = chest.quaternion.clone();
  view.hit(WHITE, 1, false, { x: 1, z: 0, strength: 1 });
  view.sync(DT, STAND, SYNC);
  assert.ok(view.startAction('swing', 0.4, 0.3));
  assert.ok(chest.quaternion.angleTo(clip) < 1e-6);
  view.dispose();
});

void test('a hit with no blow, as on the hero, only flashes', (): void => {
  const { view, chest, flashes } = struck();
  view.sync(DT, STAND, SYNC);
  const clip: Quaternion = chest.quaternion.clone();
  view.hit(WHITE, 1, false);
  view.sync(DT, STAND, SYNC);
  assert.ok(chest.quaternion.angleTo(clip) < 1e-6);
  assert.ok(Math.abs(view.rig.root.rotation.z) < 1e-9);
  assert.ok(must(flashes.at(-1), 'flash') > 0);
  view.dispose();
});

void test('the flash runs on real time, so a hit-stop holds the pose without holding the body white', (): void => {
  const { view, flashes } = struck();
  view.hit(WHITE, 1, false, { x: 1, z: 0, strength: 1 });
  for (let frame: number = 0; frame < 7; frame += 1) view.sync(HELD, STAND, { ...SYNC, wallDt: DT });
  assert.equal(must(flashes.at(-1), 'flash'), 0);
  view.dispose();
});

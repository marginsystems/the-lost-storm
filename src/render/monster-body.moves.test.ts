import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Object3D, Quaternion } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, MonsterDef, RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR } from './actor-view.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { createMonsterBodyMaker } from './monster-body.ts';

const DT: number = 1 / 60;
const WHITE: Color = new Color(0xffffff);
const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true, reducePhysiqueMotion: true };
const STILL: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
const content: Content = loadContent();

function bodyOf(id: string): ActorView {
  const def: MonsterDef = must(content.monsters.get(id), id);
  const rig: RigDef = must(content.rigs.get(def.rig), def.rig);
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
  let below: Object3D = template;
  for (const name of [...(rig.flex?.['torso'] ?? []), ...(rig.flex?.['head'] ?? [])]) {
    const bone: Object3D = new Object3D();
    bone.name = name;
    bone.position.set(0, 0, 0.2);
    below.add(bone);
    below = bone;
  }
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const loaded: LoadedRig = { def: rig, template, clips: { idle, run: idle, gaits: [], hit: [], death: [idle], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[rig.id, loaded]]), wearables: new Map(), attachments: new Map() };
  const view: ActorView = must(createMonsterBodyMaker(library, content, false)({ def, facing: 0 }), `${id} body`);
  view.sync(DT, STILL, SYNC);
  return view;
}

function run(view: ActorView, seconds: number, over: Partial<ActorPose> = {}, options: Partial<SyncOptions> = {}): void {
  for (let time: number = 0; time < seconds; time += DT) view.sync(DT, { ...STILL, ...over }, { ...SYNC, ...options });
}

function headOf(view: ActorView, name: string): Quaternion {
  return must(view.rig.root.getObjectByName(name), name).getWorldQuaternion(new Quaternion());
}

void test('a wolf as the game builds it crouches before it strikes', (): void => {
  const view: ActorView = bodyOf('wolf');
  const tall: number = view.rig.root.scale.y;
  view.startAction('pounce', 1, 0.5, true);
  run(view, 0.6, { busy: true });
  assert.ok(view.rig.root.scale.y < tall * 0.9);
  view.dispose();
});

void test('a wolf as the game builds it turns its head to the hero', (): void => {
  const [hunting, calm]: readonly [ActorView, ActorView] = [bodyOf('wolf'), bodyOf('wolf')];
  run(hunting, 1, {}, { look: { x: 4, z: 1 } });
  run(calm, 1, {}, { look: { x: -4, z: 1 } });
  assert.ok(headOf(hunting, 'Head').angleTo(headOf(calm, 'Head')) > 0.7);
  hunting.dispose();
  calm.dispose();
});

void test('a wasp as the game builds it leans into its flight', (): void => {
  const view: ActorView = bodyOf('cave_wasp');
  run(view, 1, { motion: 'stride', gait: 6 });
  assert.ok(view.rig.root.rotation.x > 0.2);
  view.dispose();
});

void test('a rat as the game builds it sags when it is staggered', (): void => {
  const view: ActorView = bodyOf('rat');
  const tall: number = view.rig.root.scale.y;
  view.hit(WHITE, 0, true, null);
  run(view, 0.1);
  assert.ok(view.rig.root.scale.y < tall * 0.9);
  view.dispose();
});

void test('a spider as the game builds it is thrown when it is slain', (): void => {
  const view: ActorView = bodyOf('spider');
  view.hit(WHITE, 1, false, { x: 1, z: 0, strength: 1 });
  view.die(true);
  let highest: number = 0;
  for (let deadTime: number = DT; deadTime < 1; deadTime += DT) {
    view.sync(DT, { ...STILL, deadTime }, SYNC);
    highest = Math.max(highest, view.rig.root.position.y);
  }
  assert.ok(highest > 0.1);
  view.dispose();
});

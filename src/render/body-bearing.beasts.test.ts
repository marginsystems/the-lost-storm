import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, BoxGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Quaternion } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import { bearing } from './body-bearing.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';

const DT: number = 1 / 60;
const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true };
const STILL: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
const wolf: RigDef = must(loadContent().rigs.get('wolf'), 'wolf rig');

function rolling(from: number): () => number {
  let at: number = from;
  return (): number => {
    at = (at + 0.381966) % 1;
    return at;
  };
}

function under(parent: Object3D, name: string, y: number, z: number): Object3D {
  const bone: Object3D = new Object3D();
  bone.name = name;
  bone.position.set(0, y, z);
  parent.add(bone);
  return bone;
}

function beast(from: number, def: RigDef = wolf): ActorView {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
  const back: Object3D = under(template, 'Back', 0.8, -0.3);
  under(back, 'BackLeg', -0.8, 0);
  under(back, 'Tail1', 0, -0.2);
  under(under(under(under(back, 'Torso3', 0, 0.5), 'Neck1', 0, 0.2), 'Neck3', 0, 0.2), 'Head', 0, 0.15);
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const loaded: LoadedRig = { def, template, clips: { idle, run: idle, gaits: [], hit: [], death: [idle], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  return bearing(createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, 0), rolling(from));
}

function boneOf(view: ActorView, name: string): Quaternion {
  return must(view.rig.root.getObjectByName(name), name).quaternion;
}

function stand(view: ActorView, seconds: number, over: Partial<ActorPose> = {}): void {
  for (let time: number = 0; time < seconds; time += DT) view.sync(DT, { ...STILL, ...over }, SYNC);
}

void test('two wolves of a pack stand differently, and neither is ever quite still', (): void => {
  const [one, two]: readonly [ActorView, ActorView] = [beast(0.1), beast(0.7)];
  stand(one, 1);
  stand(two, 1);
  assert.ok(boneOf(one, 'Head').angleTo(boneOf(two, 'Head')) > 0.05);
  assert.ok(boneOf(one, 'Torso3').angleTo(boneOf(two, 'Torso3')) > 0.01);
  const before: Quaternion = boneOf(one, 'Head').clone();
  let furthest: number = 0;
  for (let step: number = 0; step < 60; step += 1) {
    stand(one, 0.1);
    furthest = Math.max(furthest, boneOf(one, 'Head').angleTo(before));
  }
  assert.ok(furthest > 0.05);
  one.dispose();
  two.dispose();
});

void test('the hips and the legs of a beast are never bent, so its feet stay where the clip put them', (): void => {
  const view: ActorView = beast(0.4);
  stand(view, 2);
  assert.ok(boneOf(view, 'Back').equals(new Quaternion()) && boneOf(view, 'BackLeg').equals(new Quaternion()));
  view.dispose();
});

void test('a dead beast lies as its clip left it', (): void => {
  const view: ActorView = beast(0.4);
  stand(view, 1);
  stand(view, 1.5, { deadTime: 0.5 });
  for (const name of ['Torso3', 'Neck1', 'Head', 'Tail1']) assert.ok(boneOf(view, name).equals(new Quaternion()), name);
  view.dispose();
});

void test('a rig that names no bending joints is left alone', (): void => {
  const { flex: _flex, ...stiff }: RigDef = wolf;
  const view: ActorView = beast(0.4, stiff);
  stand(view, 1);
  assert.ok(boneOf(view, 'Head').equals(new Quaternion()));
  view.dispose();
});

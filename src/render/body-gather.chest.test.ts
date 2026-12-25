import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, BoxGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigGather } from '../../sim/content/rig-gather.ts';
import type { RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import { BODY_GATHER, gathering } from './body-gather.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';

const DT: number = 1 / 60;
const WINDUP: number = 0.65;
const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true, reducePhysiqueMotion: true };
const READY: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
const WINDING: ActorPose = { ...READY, busy: true };
const SPINE: readonly string[] = ['spine_01', 'spine_02', 'spine_03'];

const rank: RigDef = must(loadContent().rigs.get('timekeeper_armoured'), 'rank rig');
const look: RigGather = must(rank.gather, 'rank gather');

function limb(name: string, parent: Object3D, x: number, y: number): Object3D {
  const bone: Object3D = new Object3D();
  bone.name = name;
  bone.position.set(x, y, 0);
  parent.add(bone);
  return bone;
}

function keeper(): ActorView {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(0.2, 0.2, 0.2), new MeshStandardMaterial()));
  const chest: Object3D = SPINE.reduce((below: Object3D, name: string): Object3D => limb(name, below, 0, 0.2), limb('pelvis', template, 0, 0.9));
  limb('Head', limb('neck_01', chest, 0, 0.2), 0, 0.1);
  limb('upperarm_l', chest, 0.2, 0.1);
  limb('upperarm_r', chest, -0.2, 0.1);
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const loaded: LoadedRig = { def: rank, template, clips: { idle, run: idle, gaits: [], hit: [], death: [idle], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[rank.id, loaded]]), wearables: new Map(), attachments: new Map() };
  const view: ActorView = gathering(createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, 0), 1);
  view.sync(DT, READY, SYNC);
  return view;
}

function run(view: ActorView, pose: ActorPose, seconds: number, options: SyncOptions = SYNC): void {
  for (let time: number = 0; time < seconds; time += DT) view.sync(DT, pose, options);
}

function chestLift(view: ActorView): number {
  const chest: Object3D = must(view.rig.root.getObjectByName('spine_03'), 'chest');
  view.rig.root.updateMatrixWorld(true);
  return new Vector3(0, 0, 1).applyQuaternion(chest.getWorldQuaternion(new Quaternion())).y;
}

void test('a keeper opens its chest before half of the warning is over, and throws it forward with the blow', (): void => {
  const view: ActorView = keeper();
  assert.equal(chestLift(view), 0);
  view.startAction('attack', WINDUP, 0.5, true);
  run(view, WINDING, WINDUP * 0.5);
  assert.ok(chestLift(view) > Math.sin(look.arch) * 0.75);
  run(view, WINDING, WINDUP * 0.5 - BODY_GATHER.lead - DT * 2);
  assert.ok(chestLift(view) > Math.sin(look.arch));
  run(view, WINDING, BODY_GATHER.lead + DT * 2 + BODY_GATHER.springTime / 2);
  assert.ok(chestLift(view) < 0);
  run(view, WINDING, 1);
  assert.ok(Math.abs(chestLift(view)) < 1e-3);
  view.dispose();
});

void test('its feet stay where they stand all through the warning', (): void => {
  const view: ActorView = keeper();
  view.startAction('attack', WINDUP, 0.5, true);
  for (let time: number = 0; time < WINDUP; time += DT) {
    view.sync(DT, WINDING, SYNC);
    assert.equal(Math.hypot(view.rig.root.position.x, view.rig.root.position.z), 0);
  }
  view.dispose();
});

void test('a body that cannot be seen is not bent, and one that goes out of sight is not left bent', (): void => {
  const view: ActorView = keeper();
  view.startAction('attack', WINDUP, 0.5, true);
  run(view, WINDING, WINDUP * 0.5);
  const chest: Object3D = must(view.rig.root.getObjectByName('spine_03'), 'chest');
  assert.notEqual(chest.quaternion.x, 0);
  run(view, WINDING, DT, { ...SYNC, seen: false });
  assert.equal(chest.quaternion.x, 0);
  view.dispose();
});

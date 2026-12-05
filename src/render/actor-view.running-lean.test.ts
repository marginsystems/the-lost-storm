import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D, Quaternion } from 'three';
import { AnimationClip, Bone, Group, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';

const DT: number = 1 / 60;
const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true, runningLean: true };
const RUN: ActorPose = { pos: { x: 3, z: 4 }, facing: 0, motion: 'stride', gait: 7, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };

function bone(parent: Object3D, name: string): Bone {
  const child: Bone = new Bone();
  child.name = name;
  parent.add(child);
  return child;
}

function runner(def: RigDef): ActorView {
  const template: Group = new Group();
  const hips: Bone = bone(template, 'pelvis');
  const chest: Bone = bone(hips, 'spine_03');
  chest.position.y = 1;
  chest.rotation.x = 0.15;
  bone(chest, 'Head');
  bone(hips, 'foot_l').position.set(-0.2, 0, 0.4);
  const run: AnimationClip = new AnimationClip('run', 1, []);
  const clips: RigClipSet = { idle: new AnimationClip('idle', 1, []), run, gaits: [{ clip: run, groundSpeed: 7 }], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  return createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, RUN.facing);
}

void test('a running turn banks the chest into either turn, keeps the feet and heading, then releases the pose', (): void => {
  const content: Content = loadContent();
  const def: RigDef = must(content.rigs.get(content.player.hero.rig), 'hero rig');
  for (const turn of [-1, 1]) {
    const bent: ActorView = runner(def);
    const plain: ActorView = runner(def);
    const chest: Object3D = must(bent.rig.root.getObjectByName('spine_03'), 'chest');
    const plainChest: Object3D = must(plain.rig.root.getObjectByName(chest.name), 'plain chest');
    const foot: Object3D = must(bent.rig.root.getObjectByName('foot_l'), 'foot');
    const plainFoot: Object3D = must(plain.rig.root.getObjectByName(foot.name), 'plain foot');
    const pose: ActorPose = { ...RUN, facing: (turn * Math.PI) / 2 };
    for (let frame: number = 0; frame < 4; frame += 1) {
      bent.sync(DT, pose, SYNC);
      plain.sync(DT, pose, { ...SYNC, runningLean: false });
    }
    assert.ok(chest.quaternion.z * turn < -0.015);
    assert.ok(bent.rig.root.quaternion.equals(plain.rig.root.quaternion));
    assert.ok(foot.getWorldPosition(new Vector3()).equals(plainFoot.getWorldPosition(new Vector3())));
    const neutral: Quaternion = plainChest.quaternion.clone();
    const stop: ActorPose = { ...pose, motion: 'still', gait: 0 };
    for (let frame: number = 0; frame < 60; frame += 1) bent.sync(DT, stop, SYNC);
    assert.ok(chest.quaternion.equals(neutral));
    bent.sync(DT, RUN, SYNC);
    assert.ok(!chest.quaternion.equals(neutral));
    bent.sync(DT, { ...RUN, busy: true }, SYNC);
    assert.ok(chest.quaternion.equals(neutral));
    bent.dispose();
    plain.dispose();
  }
});

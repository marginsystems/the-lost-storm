import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BoxGeometry, Group, Mesh, QuaternionKeyframeTrack, type Object3D, type Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { createActorView, type ActorPose, type ActorView, type SyncOptions } from './actor-view.ts';
import { heldBlade } from './blade-sampler.ts';
import { instantiateRig, type ActionClip, type CharacterLibrary, type LoadedRig } from './character-loader.ts';

const content = loadContent();
const POSE: ActorPose = { pos: { x: 0, z: 0 }, motion: 'still', busy: true, facing: 0, gait: 0, knockTime: 0, deadTime: 0, beat: null, held: false };
const OPTIONS: SyncOptions = { runningLean: false, swordRange: 2, seen: true, turnRate: 22, rise: 1, floor: 0 };

function bone(parent: Object3D, name: string, x: number, y: number, z: number): Bone {
  const child = new Bone();
  child.name = name;
  child.position.set(x, y, z);
  parent.add(child);
  return child;
}

function warrior(): ActorView {
  const def = must(content.rigs.get('hero_man'), 'warrior');
  const template = new Group();
  const pelvis = bone(template, 'pelvis', 0, 0.9, 0);
  const spine = bone(pelvis, 'spine_01', 0, 0.2, 0);
  const chest = bone(spine, 'spine_03', 0, 0.2, 0);
  bone(chest, 'Head', 0, 0.28, 0);
  for (const side of ['l', 'r']) {
    const x: number = side === 'l' ? 0.2 : -0.2;
    const shoulder = bone(chest, 'upperarm_' + side, x, 0.1, 0);
    const elbow = bone(shoulder, 'lowerarm_' + side, 0, -0.23, 0.18);
    bone(elbow, 'hand_' + side, 0, 0.08, 0.24);
    bone(pelvis, 'ball_' + side, x, -0.82, 0);
  }
  const actions = new Map<string, ActionClip>();
  for (const name of ['roll', 'attack', 'slam']) {
    const source = must(def.clips.actions[name], name);
    const track = new QuaternionKeyframeTrack('lowerarm_r.quaternion', [0], [0, 0, 0, 1]);
    actions.set(name, { clip: new AnimationClip(source.clip, 1, [track]), impactTime: source.impactFraction });
  }
  const idle = new AnimationClip('idle', 1, []);
  const loaded: LoadedRig = {
    def, template, bodyParts: [], bodyMasks: new Map(), fitted: new Map(),
    clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions, unarmed: null, stances: new Map() },
  };
  const sword = must(content.attachments.get('stormglass_longsword'), 'sword');
  const steel = new Mesh(new BoxGeometry(0.04, 1, 0.08));
  steel.position.y = 0.5;
  const library: CharacterLibrary = {
    rigs: new Map([[def.id, loaded]]), wearables: new Map(),
    attachments: new Map([[sword.id, { def: sword, template: new Group().add(steel) }]]),
  };
  const rig = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  rig.setGear([sword.id]);
  return createActorView(rig, 1, 0, undefined, undefined, true);
}

void test('short cuts and slams inherit the braced dive without a jump or a late impact', (): void => {
  for (const hz of [30, 60, 120]) for (const time of [0.36, 0.48, 0.52]) {
    for (const [name, windup] of [['attack', 0.0894], ['slam', 0.35]] as const) {
      const view = warrior();
      const blade = must(heldBlade(view.rig), 'blade');
      const tip = (): Vector3 => blade.holder.localToWorld(blade.tip.clone());
      const next = must(view.rig.clips.actions.get(name), name);
      assert.ok(view.startAction('roll', 0.36, 0.12));
      for (let frame: number = 0; frame < time * hz; frame++) {
        view.sync(1 / hz, { ...POSE, busy: frame < 0.48 * hz, motion: frame < 0.36 * hz ? 'dash' : 'still' }, OPTIONS);
      }
      const before: Vector3 = tip();
      assert.ok(view.startAction(name, windup, 0.2));
      view.sync(0, { ...POSE, arcLeft: windup }, OPTIONS);
      assert.ok(before.distanceTo(tip()) < 1e-5, `${hz} Hz, ${time} s into ${name}`);
      const playing = must(view.rig.mixer.existingAction(next.clip), 'attack');
      for (let frame: number = 0; frame < windup * hz; frame++) {
        const arcLeft: number = Math.max(0, windup - (frame + 1) / hz);
        view.sync(Math.min(1 / hz, windup - frame / hz), { ...POSE, arcLeft }, OPTIONS);
      }
      assert.ok(Math.abs(playing.time - next.impactTime) < 1e-6);
      assert.equal(playing.getEffectiveWeight(), 1);
      view.dispose();
    }
  }
});

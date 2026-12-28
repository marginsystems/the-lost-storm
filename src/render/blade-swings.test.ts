import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AnimationAction, Object3D } from 'three';
import { AnimationClip, Bone, BoxGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, QuaternionKeyframeTrack, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { AttachmentDef, Content, RigDef, SkillDef } from '../../sim/content/types.ts';
import { heroOf } from '../../sim/hero.ts';
import type { ActionState } from '../../sim/world/types.ts';
import { bladeImpact } from './blade-impact.ts';
import { createBladeSampler, heldBlade } from './blade-sampler.ts';
import type { BladeSwing, BladeSwings } from './blade-swings.ts';
import { createBladeSwings } from './blade-swings.ts';
import type { ActionClip, CharacterLibrary, LoadedRig, RigInstance } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { gleamTime, WEAPON_GLEAM } from './weapon-gleam.ts';

const content: Content = loadContent();
const def: RigDef = must(content.rigs.get(heroOf(content, 'man').rig), 'the man');
const HERO: number = 1;
const SWING = { length: 1, from: 0.4, to: 0.5, impact: 0.48, weapon: 1, longer: 1.6 } as const;

function turnAt(angle: number): number[] {
  return new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), angle).toArray();
}

function swingClip(turn: number): AnimationClip {
  const times: number[] = [0, SWING.from, (SWING.from + SWING.to) / 2, SWING.to, SWING.length];
  return new AnimationClip('swing', SWING.length, [
    new QuaternionKeyframeTrack('arm.quaternion', times, [0, 0, turn / 2, turn, turn].flatMap(turnAt)),
    new QuaternionKeyframeTrack('a_bone_of_the_other_arm.quaternion', [0, 1], [...turnAt(0), ...turnAt(1)]),
  ]);
}

function armed(turn: number, weapon: string | null = 'rusted_blade'): RigInstance {
  const template: Group = new Group();
  const arm: Bone = new Bone();
  arm.name = 'arm';
  arm.position.y = 1.2;
  const hand: Bone = new Bone();
  hand.name = must(def.sockets['hand_r'], 'hand').bone;
  hand.position.z = 0.6;
  arm.add(hand);
  template.add(arm);
  const swing: ActionClip = { clip: swingClip(turn), impactTime: SWING.impact };
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const loaded: LoadedRig = { def, template, clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map([['attack', swing]]), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const sword: Group = new Group();
  const steel: Mesh = new Mesh(new BoxGeometry(0.1, SWING.weapon, 0.02), new MeshStandardMaterial());
  steel.position.y = SWING.weapon / 2;
  sword.add(steel);
  const attachment: AttachmentDef = must(content.attachments.get('rusted_blade'), 'blade');
  const longer: Group = new Group();
  const longSteel: Mesh = new Mesh(new BoxGeometry(0.1, SWING.longer, 0.02), new MeshStandardMaterial());
  longSteel.position.y = SWING.longer / 2;
  longer.add(longSteel);
  const library: CharacterLibrary = {
    rigs: new Map([[def.id, loaded]]),
    attachments: new Map([
      ['rusted_blade', { def: attachment, template: sword }],
      ['longer_blade', { def: attachment, template: longer }],
    ]),
    wearables: new Map(),
  };
  const rig: RigInstance = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  rig.setGear(weapon === null ? [] : [weapon]);
  return rig;
}

void test('a melee flash follows the loaded blade and the struck joint, with no phantom hit when either leaves', (): void => {
  const striker = armed(0);
  const target = armed(0, null);
  striker.root.position.set(2, 1.3, 8);
  striker.root.rotation.y = 0.78;
  striker.root.scale.setScalar(1.34);
  target.root.position.set(5, 1, 3);
  const bone = new Bone();
  bone.name = 'spine_02';
  target.model.add(bone);
  const resolve = bladeImpact((id: number): RigInstance | undefined => [striker, target][id]);
  const blade = must(heldBlade(striker), 'steel');
  const mid = blade.holder.localToWorld(blade.hilt.clone().lerp(blade.tip, 0.6));
  bone.position.copy(target.model.worldToLocal(mid.clone()));
  assert.ok(must(resolve(0, 1), 'contact').distanceTo(mid) < 1e-6);
  assert.equal(resolve(1, 0), null);
  assert.equal(resolve(0, 0), null);
  assert.equal(resolve(0, 3), null);
  target.root.visible = false;
  assert.equal(resolve(0, 1), null);
  target.root.visible = true;
  striker.root.position.x += 1;
  assert.equal(resolve(0, 1), null);
  target.root.position.x += 1;
  assert.ok(must(resolve(0, 1), 'moved contact').distanceTo(mid.add(new Vector3(1, 0, 0))) < 1e-6);
  striker.setGear([]);
  assert.equal(resolve(0, 1), null);
});

function acting(skill: SkillDef): ActionState {
  return { skill, phase: 'windup', timeLeft: 1, windup: 1, recovery: 0, direction: { x: 0, z: 1 }, target: null, travelSpeed: 0, travelLeft: 0, slot: 0, elapsed: 0, goal: null, turned: 0, steeredAt: 0 };
}

const cleave: SkillDef = must(content.skills.get('cleave'), 'cleave');
const bolt: SkillDef = must(content.skills.get('storm_bolt'), 'storm bolt');

interface Shown {
  readonly swings: BladeSwings;
  readonly swing: BladeSwing;
  readonly play: (from: number, to: number) => void;
  readonly seen: () => number;
  readonly places: () => readonly number[];
}

function fighting(rig: RigInstance): Shown {
  const scene: Group = new Group();
  const swings: BladeSwings = createBladeSwings(scene);
  const swing: BladeSwing = swings.join(rig);
  const action: AnimationAction = rig.mixer.clipAction(must(rig.clips.actions.get('attack'), 'attack').clip);
  action.play();
  return {
    swings,
    swing,
    play: (from: number, to: number): void => {
      for (let time: number = from; time <= to; time += 1 / 60) {
        action.time = time;
        rig.mixer.update(0);
        swing.step(1 / 60);
      }
    },
    seen: (): number => scene.children.filter((child: Object3D): boolean => child.visible).length,
    places: (): readonly number[] => scene.children.filter((child: Object3D): boolean => child.visible).map((child: Object3D): number => new Vector3().setFromMatrixPosition(child.matrix).x),
  };
}

void test('the blade is measured from the model in the hand, tip and hilt', (): void => {
  const blade = must(heldBlade(armed(2)), 'blade');
  assert.ok(Math.abs(blade.tip.y - SWING.weapon) < 1e-6);
  assert.ok(blade.hilt.y > 0 && blade.hilt.y < blade.tip.y / 2);
  assert.equal(heldBlade(armed(2, null)), null);
});

void test('the moment weapons change the new one is the blade, though the old one is still shrinking away in the hand', (): void => {
  const rig: RigInstance = armed(2);
  rig.setGear(['longer_blade']);
  assert.ok(Math.abs(must(heldBlade(rig), 'blade').tip.y - SWING.longer) < 1e-6);
  rig.setGear([]);
  assert.equal(heldBlade(rig), null);
});

void test('a weapon that comes into an empty hand gleams once, and one the hero already had does not', (): void => {
  const rig: RigInstance = armed(2.4, null);
  const shown: Shown = fighting(rig);
  shown.swing.step(1 / 60);
  rig.setGear(['rusted_blade']);
  for (let clock: number = 0; clock < WEAPON_GLEAM.flareAt; clock += 1 / 60) shown.swing.step(1 / 60);
  assert.equal(shown.seen(), 1);
  for (let clock: number = 0; clock < gleamTime(); clock += 1 / 60) shown.swing.step(1 / 60);
  assert.equal(shown.seen(), 0);
  const ready: Shown = fighting(armed(2.4));
  for (let clock: number = 0; clock < WEAPON_GLEAM.flareAt; clock += 1 / 60) ready.swing.step(1 / 60);
  assert.equal(ready.seen(), 0);
});

void test('a weapon gleams though the other hand was filled first', (): void => {
  const rig: RigInstance = armed(2.4, null);
  const shield: Group = new Group();
  const shown: Shown = fighting({ ...rig, inHands: (): readonly Object3D[] => [shield, ...(rig.inHands?.() ?? [])] });
  shown.swing.step(1 / 60);
  rig.setGear(['rusted_blade']);
  for (let clock: number = 0; clock < WEAPON_GLEAM.flareAt; clock += 1 / 60) shown.swing.step(1 / 60);
  assert.equal(shown.seen(), 1);
});

void test('the path follows the hand of the clip and covers its strike', (): void => {
  const rig: RigInstance = armed(2.4);
  const clip: ActionClip = must(rig.clips.actions.get('attack'), 'attack');
  const sampler = createBladeSampler(rig);
  const path = must(sampler.path(clip.clip, clip.impactTime), 'path');
  assert.ok(path.from > SWING.from - 0.05 && path.to < SWING.to + 0.05, `${path.from} to ${path.to}`);
  assert.equal(sampler.path(clip.clip, clip.impactTime), path);
  assert.notEqual(sampler.path(clip.clip, clip.impactTime / 2), path);
  assert.equal(sampler.path(clip.clip, clip.impactTime), path);
  assert.equal(rig.mixer.existingAction(clip.clip), null);
});

void test('a swing draws its trail while the blade strikes and is gone soon after', (): void => {
  const shown: Shown = fighting(armed(2.4));
  shown.swing.begin('attack');
  shown.swing.aim(HERO, acting(cleave));
  assert.equal(shown.swings.drew(HERO), true);
  shown.play(0, 0.3);
  assert.equal(shown.seen(), 0);
  shown.play(0.44, 0.46);
  assert.equal(shown.seen(), 1);
  shown.play(0.5, 0.99);
  assert.equal(shown.seen(), 0);
});

void test('once the strike is over the light stays where the blade cut, though the hero walks on', (): void => {
  const rig: RigInstance = armed(2.4);
  const shown: Shown = fighting(rig);
  shown.swing.begin('attack');
  shown.swing.aim(HERO, acting(cleave));
  rig.root.position.x = 1;
  shown.play(0.44, 0.52);
  assert.deepEqual(shown.places(), [1]);
  rig.root.position.x = 4;
  shown.play(0.54, 0.56);
  assert.deepEqual(shown.places(), [1]);
});

void test('a turning fighter leaves the first part of the swing where it passed', (): void => {
  const rig = armed(2.4);
  const shown = fighting(rig);
  shown.swing.begin('attack');
  shown.swing.aim(HERO, acting(cleave));
  rig.root.position.x = 3;
  shown.play(0.28, 0.44);
  assert.deepEqual(shown.places(), [3]);
  rig.root.position.x = 3.15;
  rig.root.rotation.y = 0.3;
  shown.play(0.45, 0.47);
  assert.deepEqual(shown.places(), [3]);
  rig.setGear([]);
  shown.play(0.48, 0.48);
  assert.equal(shown.swings.drew(HERO), false);
  shown.play(0.49, 0.72);
  assert.equal(shown.seen(), 0);
});

void test('two quick swings overlap, each with its own trail', (): void => {
  const shown: Shown = fighting(armed(2.4));
  shown.swing.begin('attack');
  shown.swing.aim(HERO, acting(cleave));
  shown.play(0.44, 0.56);
  shown.swing.begin('attack');
  shown.swing.aim(HERO, acting(cleave));
  shown.play(0.44, 0.46);
  assert.equal(shown.seen(), 2);
});

void test('a cast, an empty hand and a clip that does not swing leave the drawing to the skill', (): void => {
  const cast: Shown = fighting(armed(2.4));
  cast.swing.begin('attack');
  cast.swing.aim(HERO, acting(bolt));
  assert.equal(cast.swings.drew(HERO), false);
  for (const rig of [armed(2.4, null), armed(0.1)]) {
    const shown: Shown = fighting(rig);
    shown.swing.begin('attack');
    shown.swing.aim(HERO, acting(cleave));
    assert.equal(shown.swings.drew(HERO), false);
  }
});

void test('a cast after a swing no longer counts as drawn, and a new zone clears the air', (): void => {
  const shown: Shown = fighting(armed(2.4));
  shown.swing.begin('attack');
  shown.swing.aim(HERO, acting(cleave));
  shown.play(0.44, 0.48);
  shown.swing.clear();
  assert.equal(shown.seen(), 0);
  assert.equal(shown.swings.drew(HERO), false);
});

void test('a swing cut short before its strike hands the drawing back to the skill', (): void => {
  const interrupted: Shown = fighting(armed(2.4));
  interrupted.swing.begin('attack');
  interrupted.swing.aim(HERO, acting(cleave));
  interrupted.swing.release();
  assert.equal(interrupted.swings.drew(HERO), false);

  const rig: RigInstance = armed(2.4);
  const faded: Shown = fighting(rig);
  faded.swing.begin('attack');
  faded.swing.aim(HERO, acting(cleave));
  faded.play(0.44, 0.46);
  assert.equal(faded.swings.drew(HERO), true);
  must(rig.mixer.existingAction(must(rig.clips.actions.get('attack'), 'attack').clip), 'action').setEffectiveWeight(0);
  faded.play(0.47, 0.47);
  assert.equal(faded.swings.drew(HERO), false);
});

void test('a swing that finished its strike stays drawn until the next one', (): void => {
  const shown: Shown = fighting(armed(2.4));
  shown.swing.begin('attack');
  shown.swing.aim(HERO, acting(cleave));
  shown.play(0.3, 0.99);
  assert.equal(shown.swings.drew(HERO), true);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, BoxGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Quaternion, QuaternionKeyframeTrack, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { spawnMonster } from '../../sim/world/spawn.ts';
import type { MonsterState, PlayerState, World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { gazeToward, gazing, huntedAt, HUNTING_GAZE, mayGaze } from './hunting-gaze.ts';

const DT: number = 1 / 60;
const HERE: ReadonlyVec2 = { x: 0, z: 0 };
const BASE: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true };
const STILL: ActorPose = { pos: HERE, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
const LEFT: ReadonlyVec2 = { x: 4, z: 4 };
const wolf: RigDef = must(loadContent().rigs.get('wolf'), 'wolf rig');
const NECK: readonly string[] = ['Torso3', 'Neck1', 'Neck2', 'Neck3', 'Head'];
const TILT: Quaternion = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.2);

function beast(): ActorView {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
  let below: Object3D = template;
  for (const name of NECK) {
    const bone: Object3D = new Object3D();
    bone.name = name;
    bone.position.set(0, 0, 0.2);
    below.add(bone);
    below = bone;
  }
  const idle: AnimationClip = new AnimationClip('idle', 1, [new QuaternionKeyframeTrack('Head.quaternion', [0, 1], [...TILT.toArray(), ...TILT.toArray()])]);
  const loaded: LoadedRig = { def: wolf, template, clips: { idle, run: idle, gaits: [], hit: [], death: [idle], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[wolf.id, loaded]]), wearables: new Map(), attachments: new Map() };
  return gazing(createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, 0));
}

function headYaw(view: ActorView): number {
  view.rig.root.updateMatrixWorld(true);
  const ahead: Vector3 = new Vector3(0, 0, 1).applyQuaternion(must(view.rig.root.getObjectByName('Head'), 'head').getWorldQuaternion(new Quaternion()));
  return Math.atan2(ahead.x, ahead.z);
}

function run(view: ActorView, seconds: number, look: ReadonlyVec2 | null, over: Partial<ActorPose> = {}): void {
  for (let time: number = 0; time < seconds; time += DT) view.sync(DT, { ...STILL, ...over }, { ...BASE, look });
}

void test('a hunting beast turns its head to the side the hero stands on, and back when the hunt ends', (): void => {
  const view: ActorView = beast();
  run(view, 1, null);
  assert.ok(Math.abs(headYaw(view)) < 0.01);
  run(view, 1, LEFT);
  assert.ok(headYaw(view) > 0.6);
  run(view, 1, { x: -4, z: 4 });
  assert.ok(headYaw(view) < -0.6);
  run(view, 1, null);
  assert.ok(Math.abs(headYaw(view)) < 0.01);
  view.dispose();
});

void test('the pose of the clip is given back to the last digit, however long the head was turned', (): void => {
  const view: ActorView = beast();
  run(view, 0.5, null);
  const head: Object3D = must(view.rig.root.getObjectByName('Head'), 'head');
  const clip: readonly number[] = head.quaternion.toArray();
  run(view, 2, LEFT);
  assert.notDeepEqual(head.quaternion.toArray(), clip);
  run(view, 2, null);
  assert.deepEqual(head.quaternion.toArray(), clip);
  view.dispose();
});

void test('a beast that strikes, reels, leaps or is dead looks straight ahead', (): void => {
  for (const over of [{ busy: true }, { knockTime: 0.2 }, { motion: 'lunge' }, { motion: 'knocked' }, { deadTime: 0.5 }, { beat: 1 }] satisfies readonly Partial<ActorPose>[]) {
    assert.equal(mayGaze({ ...STILL, ...over }), false, JSON.stringify(over));
  }
  const view: ActorView = beast();
  run(view, 1, LEFT);
  run(view, 1, LEFT, { busy: true });
  assert.ok(Math.abs(headYaw(view)) < 0.01);
  view.dispose();
});

void test('a beast held still in time keeps its head where it was', (): void => {
  const view: ActorView = beast();
  run(view, 1, LEFT);
  const turned: number = headYaw(view);
  run(view, 1, { x: -4, z: 4 }, { held: true });
  assert.ok(Math.abs(headYaw(view) - turned) < 0.01);
  view.dispose();
});

void test('a neck turns only so far, and gives up smoothly on a hero right behind', (): void => {
  const round: readonly number[] = Array.from({ length: 721 }, (_: unknown, step: number): number => ((step - 360) / 360) * Math.PI);
  const turns: readonly number[] = round.map((angle: number): number => gazeToward(HERE, 0, 1, { x: Math.sin(angle) * 5, z: Math.cos(angle) * 5 }).yaw);
  for (const turn of turns) assert.ok(Math.abs(turn) <= HUNTING_GAZE.yaw);
  for (const [index, turn] of turns.entries()) assert.ok(Math.abs(turn - (turns[index - 1] ?? turn)) < 0.03);
  assert.ok(Math.abs(turns[0] ?? 1) < 1e-9);
});

void test('a low beast looks up at the hero, more so up close, and a hero on top of it is not stared at', (): void => {
  const pitch = (away: number): number => gazeToward(HERE, 0, 0.4, { x: 0, z: away }).pitch;
  assert.ok(pitch(3) < pitch(8) && pitch(8) < 0);
  assert.ok(pitch(1) >= -HUNTING_GAZE.up);
  assert.deepEqual(gazeToward(HERE, 0, 0.4, { x: 0.1, z: 0 }), { yaw: 0, pitch: 0 });
});

void test('only an awake enemy hunts, and it hunts its foe or else the nearest living hero', (): void => {
  const world: World = worldIn(loadContent(), 'hideout', 1);
  const { pos }: PlayerState = world.player;
  const monster: MonsterState = spawnMonster(world, must(world.content.monsters.get('wolf'), 'wolf'), world.nextPackId, { x: pos.x + 3, z: pos.z }, { summonerId: null, scatter: 0, revived: false, level: 1 });
  monster.spawnTime = 0;
  assert.equal(huntedAt(world, monster), null);
  monster.aggro = true;
  assert.equal(huntedAt(world, monster), world.player.pos);
  const far: PlayerState = { ...world.player, id: 9001, pos: { x: pos.x + 50, z: pos.z } };
  world.heroes.push(far);
  assert.equal(huntedAt(world, monster), world.player.pos);
  monster.foeId = far.id;
  assert.equal(huntedAt(world, monster), far.pos);
  far.alive = false;
  assert.equal(huntedAt(world, monster), world.player.pos);
  monster.returning = true;
  assert.equal(huntedAt(world, monster), null);
});

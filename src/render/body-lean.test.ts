import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, BoxGeometry, type Euler, Group, Mesh, MeshStandardMaterial, type Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigLean } from '../../sim/content/rig-lean.ts';
import type { RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import { drifting, leaning, leanInto, leanShare, type Drift } from './body-lean.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';

const DT: number = 1 / 60;
const CALM: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true, reducePhysiqueMotion: true };
const LIVELY: SyncOptions = { ...CALM, reducePhysiqueMotion: false };
const STILL: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
const FLYING: ActorPose = { ...STILL, motion: 'stride', gait: 6 };
const TURN: number = 3;

const wasp: RigDef = must(loadContent().rigs.get('beetle'), 'wasp rig');
const look: RigLean = must(wasp.lean, 'wasp lean');

function rolling(from: number): () => number {
  let at: number = from;
  return (): number => {
    at = (at + 0.381966) % 1;
    return at;
  };
}

function flyer(from: number = 0.3, def: RigDef = wasp): ActorView {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const loaded: LoadedRig = { def, template, clips: { idle, run: idle, gaits: [], hit: [], death: [idle], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  return leaning(createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, 0), 1, rolling(from));
}

function fly(view: ActorView, seconds: number, pose: ActorPose, options: SyncOptions = CALM, turnRate: number = 0): Euler {
  let facing: number = pose.facing;
  for (let time: number = 0; time < seconds; time += DT) {
    facing += turnRate * DT;
    view.sync(DT, { ...pose, facing }, options);
  }
  return view.rig.root.rotation;
}

void test('a flyer pitches into its speed and hangs level when it stops', (): void => {
  const view: ActorView = flyer();
  assert.ok(Math.abs(fly(view, 1, FLYING).x - look.pitch) < 0.01);
  assert.ok(Math.abs(fly(view, 1, STILL).x) < 1e-3);
  assert.ok(leanInto(look, 2, 0).pitch < leanInto(look, 4, 0).pitch);
  assert.equal(leanInto(look, 60, 0).pitch, look.pitch);
  view.dispose();
});

void test('a body banks into the side it turns to, and never past its limit', (): void => {
  const left: ActorView = flyer();
  const right: ActorView = flyer();
  assert.ok(fly(left, 0.6, FLYING, CALM, TURN).z < -look.bank * 0.4);
  assert.ok(fly(right, 0.6, FLYING, CALM, -TURN).z > look.bank * 0.4);
  for (let step: number = 0; step < 60; step += 1) assert.ok(Math.abs(fly(left, DT, { ...FLYING, facing: step }, CALM).z) <= look.bank + 1e-9);
  left.dispose();
  right.dispose();
});

void test('a hovering body drifts within its reach, and two of a swarm never drift alike', (): void => {
  const [one, two]: readonly [(time: number) => Drift, (time: number) => Drift] = [drifting(look.drift, rolling(0.1)), drifting(look.drift, rolling(0.6))];
  let apart: number = 0;
  for (let time: number = 0; time < 40; time += 0.05) {
    const at: Drift = one(time);
    assert.ok(Math.hypot(at.aside, at.along) <= look.drift);
    apart = Math.max(apart, Math.abs(at.aside - two(time).aside));
  }
  assert.ok(apart > look.drift * 0.5);
});

function furthest(options: SyncOptions): number {
  const view: ActorView = flyer();
  const at: Vector3 = view.rig.root.position;
  let most: number = 0;
  for (let step: number = 0; step < 300; step += 1) {
    fly(view, DT, STILL, options);
    most = Math.max(most, Math.hypot(at.x, at.z));
  }
  view.dispose();
  return most;
}

void test('the drift moves the drawn body, and reduced motion leaves it out', (): void => {
  assert.ok(furthest(LIVELY) > 0.03);
  assert.ok(furthest(LIVELY) < look.drift * 1.5);
  assert.equal(furthest(CALM), 0);
});

void test('a body that strikes, is thrown back or is dead comes level', (): void => {
  for (const over of [{ busy: true }, { motion: 'knocked' }, { knockTime: 0.2 }, { deadTime: 0.5 }] satisfies readonly Partial<ActorPose>[]) assert.equal(leanShare({ ...FLYING, ...over }), 0, JSON.stringify(over));
  const view: ActorView = flyer();
  fly(view, 1, FLYING, LIVELY);
  view.die();
  const turn: Euler = fly(view, 1.5, { ...STILL, deadTime: 0.1 }, LIVELY);
  assert.ok(Math.abs(turn.x) < 1e-3 && Math.abs(turn.z) < 1e-3);
  view.dispose();
});

void test('a body held still in time keeps its lean, even at no tempo at all', (): void => {
  const view: ActorView = flyer();
  const leant: number = fly(view, 1, FLYING).x;
  assert.equal(fly(view, 1, { ...STILL, held: true }).x, leant);
  assert.equal(fly(view, 1, { ...STILL, tempo: 0 }).x, leant);
  view.dispose();
});

void test('a flyer killed while it is held still in time comes level all the same', (): void => {
  const view: ActorView = flyer();
  fly(view, 1, FLYING);
  fly(view, 0.2, { ...STILL, held: true, tempo: 0 });
  view.die();
  const turn: Euler = fly(view, 1.5, { ...STILL, held: true, tempo: 0, deadTime: 0.1 });
  assert.ok(Math.abs(turn.x) < 1e-3 && Math.abs(turn.z) < 1e-3);
  view.dispose();
});

void test('a rig that names no lean keeps its own view', (): void => {
  const { lean: _lean, ...plain }: RigDef = wasp;
  const view: ActorView = flyer(0.3, plain);
  assert.equal(fly(view, 1, FLYING, LIVELY, TURN).x, 0);
  view.dispose();
});

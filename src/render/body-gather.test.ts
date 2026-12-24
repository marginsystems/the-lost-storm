import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigGather } from '../../sim/content/rig-gather.ts';
import { GATHER_LIMITS } from '../../sim/content/rig-gather.ts';
import type { RigTumble } from '../../sim/content/rig-tumble.ts';
import type { RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import { BODY_GATHER, gatherAt, gathering, gatherMost, gatherWanted, trembleAt } from './body-gather.ts';
import { tumbling } from './body-tumble.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { takeTreads, type Tread } from './heavy-tread.ts';

const DT: number = 1 / 60;
const WINDUP: number = 1;
const AIR: number = 0.4;
const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true, reducePhysiqueMotion: true };
const READY: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
const WINDING: ActorPose = { ...READY, busy: true };
const LEAPING: ActorPose = { ...WINDING, motion: 'lunge' };

const wolf: RigDef = must(loadContent().rigs.get('wolf'), 'wolf rig');
const look: RigGather = must(wolf.gather, 'wolf gather');

function beast(def: RigDef = wolf): ActorView {
  const template: Group = new Group();
  const head: Object3D = new Object3D();
  head.name = 'Head';
  template.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()), head);
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const loaded: LoadedRig = { def, template, clips: { idle, run: idle, gaits: [], hit: [], death: [idle], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  const view: ActorView = gathering(createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, 0), 1);
  view.sync(DT, READY, SYNC);
  return view;
}

function run(view: ActorView, pose: ActorPose, seconds: number, options: SyncOptions = SYNC): void {
  for (let time: number = 0; time < seconds; time += DT) view.sync(DT, pose, options);
}

function headTurn(view: ActorView): number {
  return must(view.rig.root.getObjectByName('Head'), 'head').quaternion.x;
}

function stands(view: ActorView): void {
  const { scale, position, rotation } = view.rig.root;
  assert.deepEqual([scale.x, scale.y, scale.z, position.x, position.z, rotation.x, headTurn(view)].map((value: number): number => Math.round(value * 1000) / 1000 + 0), [1, 1, 1, 0, 0, 0, 0]);
}

void test('a body sinks, draws back and dips its head before a blow, then leaps out long and comes to rest', (): void => {
  takeTreads();
  const view: ActorView = beast();
  view.startAction('pounce', WINDUP, 0.5, true);
  run(view, WINDING, WINDUP - AIR);
  assert.ok(view.rig.root.scale.y < 1 - look.crouch * 0.8);
  assert.ok(view.rig.root.position.z < -look.back * 0.8);
  assert.ok(headTurn(view) > 0.05);
  assert.equal(takeTreads().length, 0);
  run(view, LEAPING, 0.2);
  assert.ok(view.rig.root.scale.z > 1.05);
  assert.ok(view.rig.root.position.z > 0);
  const grit: readonly Tread[] = takeTreads();
  assert.equal(grit.length, 1);
  assert.ok((grit[0]?.z ?? 0) < 0 && (grit[0]?.dirZ ?? 0) < 0);
  run(view, LEAPING, AIR - 0.2);
  run(view, WINDING, 0.8);
  stands(view);
  view.dispose();
});

void test('a bite with no leap in it springs out just before it lands, and raises no grit', (): void => {
  takeTreads();
  const view: ActorView = beast();
  view.startAction('bite', WINDUP, 0.5, true);
  run(view, WINDING, WINDUP - BODY_GATHER.lead - DT);
  assert.ok(view.rig.root.scale.y < 1 - look.crouch * 0.9);
  run(view, WINDING, BODY_GATHER.lead + DT * 3);
  assert.ok(view.rig.root.scale.y > 0.95 && view.rig.root.position.z > 0);
  assert.equal(takeTreads().length, 0);
  view.dispose();
});

void test('a windup that is broken, or is called off, lets the body up at once', (): void => {
  for (const stop of [(view: ActorView): void => view.interrupt(), (view: ActorView): void => run(view, READY, DT)]) {
    const view: ActorView = beast();
    view.startAction('pounce', WINDUP, 0.5, true);
    run(view, WINDING, 0.5);
    stop(view);
    const low: number = view.rig.root.scale.y;
    run(view, READY, 0.1);
    assert.ok(view.rig.root.scale.y > low);
    run(view, WINDING, 0.8);
    stands(view);
    view.dispose();
  }
});

void test('a body held still in time stays gathered', (): void => {
  const view: ActorView = beast();
  view.startAction('pounce', WINDUP, 0.5, true);
  run(view, WINDING, 0.6);
  const low: number = view.rig.root.scale.y;
  run(view, { ...WINDING, held: true }, 2);
  assert.ok(Math.abs(view.rig.root.scale.y - low) < 0.05);
  view.dispose();
});

void test('a beast killed while it is held still in its crouch lies at its full size', (): void => {
  const view: ActorView = beast();
  view.startAction('pounce', WINDUP, 0.5, true);
  run(view, WINDING, 0.6);
  view.die(true);
  run(view, { ...READY, held: true, tempo: 0, deadTime: 0.1 }, 1);
  assert.ok(Math.abs(view.rig.root.scale.y - 1) < 1e-3);
  view.dispose();
});

void test('a revived body stands as it did', (): void => {
  const view: ActorView = beast();
  view.startAction('pounce', WINDUP, 0.5, true);
  run(view, WINDING, 0.6);
  view.die(true);
  view.revive();
  view.sync(DT, READY, SYNC);
  stands(view);
  view.dispose();
});

void test('a short windup gathers less, and the crouch only deepens until the blow', (): void => {
  assert.ok(gatherMost(0.3) < gatherMost(0.6));
  const depths: readonly number[] = Array.from({ length: 20 }, (_: unknown, step: number): number => gatherWanted(WINDUP, (step / 20) * WINDUP));
  assert.deepEqual(depths, depths.toSorted((a: number, b: number): number => a - b));
  assert.equal(depths[0], 0);
  assert.equal(depths.at(-1), 1);
});

void test('the biggest body is never drawn further back than the limit', (): void => {
  assert.equal(gatherAt(look, 1, 4).back, GATHER_LIMITS.back);
  assert.equal(gatherAt(look, 1, 1).back, look.back);
});

void test('the body trembles only late in the windup, and not at all in reduced motion', (): void => {
  assert.equal(trembleAt(WINDUP, WINDUP * BODY_GATHER.trembleFrom * 0.9), 0);
  const sideways = (reducePhysiqueMotion: boolean): number => {
    const view: ActorView = beast();
    view.startAction('pounce', WINDUP, 0.5, true);
    let most: number = 0;
    for (let time: number = 0; time < WINDUP - BODY_GATHER.lead; time += DT) {
      view.sync(DT, WINDING, { ...SYNC, reducePhysiqueMotion });
      most = Math.max(most, Math.abs(view.rig.root.position.x));
    }
    view.dispose();
    return most;
  };
  assert.equal(sideways(true), 0);
  const shaken: number = sideways(false);
  assert.ok(shaken > 0.003 && shaken <= BODY_GATHER.tremble);
});

void test('a flyer rears back about its own middle, and stays where the sim has it but for the drawing back', (): void => {
  const bat: RigDef = must(loadContent().rigs.get('bat'), 'bat rig');
  const { back, lean }: RigGather = must(bat.gather, 'bat gather');
  const view: ActorView = beast(bat);
  view.startAction('bite', WINDUP, 0.5, true);
  run(view, WINDING, WINDUP - AIR);
  const { root } = view.rig;
  assert.ok(root.rotation.x < -lean * 0.9);
  root.updateMatrixWorld(true);
  const middle: Vector3 = new Vector3(0, (bat.height * bat.scale) / 2, 0).applyMatrix4(root.matrixWorld);
  assert.ok(Math.abs(middle.z) <= back + 1e-9);
  view.dispose();
});

function lowestEdgeSlain(crouched: boolean): number {
  const view: ActorView = tumbling(beast(), (): number => 0.7);
  const { reach }: RigTumble = must(wolf.tumble, 'wolf tumble');
  if (crouched) view.startAction('pounce', WINDUP, 0.5, true);
  run(view, crouched ? WINDING : READY, WINDUP - AIR);
  view.hit(new Color(0xffffff), 1, false, { x: 0.6, z: 0.8, strength: 1.25 });
  view.die(true);
  const { root } = view.rig;
  let lowest: number = 0;
  for (let deadTime: number = DT; deadTime < 1; deadTime += DT) {
    view.sync(DT, { ...READY, deadTime }, SYNC);
    root.updateMatrixWorld(true);
    for (let way: number = 0; way < 24; way += 1) lowest = Math.min(lowest, new Vector3(Math.sin(way) * reach, 0, Math.cos(way) * reach).applyMatrix4(root.matrixWorld).y);
  }
  view.dispose();
  return lowest;
}

void test('a beast slain in its crouch is thrown no deeper into the floor than one slain on its feet', (): void => {
  const [crouched, standing]: readonly [number, number] = [lowestEdgeSlain(true), lowestEdgeSlain(false)];
  assert.ok(crouched > standing - 0.03, `${crouched} ${standing}`);
});

void test('a rig that names no gather keeps its own view', (): void => {
  const { gather: _gather, ...plain }: RigDef = wolf;
  const view: ActorView = beast(plain);
  view.startAction('pounce', WINDUP, 0.5, true);
  run(view, WINDING, 0.6);
  stands(view);
  view.dispose();
});

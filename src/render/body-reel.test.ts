import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigReel } from '../../sim/content/rig-reel.ts';
import type { RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import type { Blow } from './body-recoil.ts';
import { reeling, reelTip } from './body-reel.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';

const DT: number = 1 / 60;
const WHITE: Color = new Color(0xffffff);
const FLOOR: number = 0.5;
const SYNC: SyncOptions = { rise: 1, floor: FLOOR, turnRate: ACTOR.turnRate, seen: true };
const EVERY_WAY: readonly number[] = Array.from({ length: 16 }, (_: unknown, index: number): number => (index / 16) * Math.PI * 2);

const spider: RigDef = must(loadContent().rigs.get('spider'), 'spider rig');
const wasp: RigDef = must(loadContent().rigs.get('beetle'), 'wasp rig');
const look: RigReel = must(spider.reel, 'spider reel');

function pose(facing: number, over: Partial<ActorPose> = {}): ActorPose {
  return { pos: { x: 0, z: 0 }, facing, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0, ...over };
}

function beast(facing: number, def: RigDef = spider): ActorView {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const loaded: LoadedRig = { def, template, clips: { idle, run: idle, gaits: [], hit: [], death: [idle], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  const view: ActorView = reeling(createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, facing), 1);
  view.sync(DT, pose(facing), SYNC);
  return view;
}

function run(view: ActorView, seconds: number, at: ActorPose): void {
  for (let time: number = 0; time < seconds; time += DT) view.sync(DT, at, SYNC);
}

function blowToward(way: number, strength: number = 1): Blow {
  return { x: Math.sin(way), z: Math.cos(way), strength };
}

function heights(view: ActorView, way: number): { readonly struck: number; readonly far: number; readonly lowest: number } {
  const root: Object3D = view.rig.root;
  root.updateMatrixWorld(true);
  const feet: readonly number[] = EVERY_WAY.map((angle: number): number => new Vector3(Math.sin(angle) * look.wide, 0, Math.cos(angle) * look.long).applyMatrix4(root.matrixWorld).y);
  const at = (angle: number): number => new Vector3(Math.sin(angle) * 0.5, 0, Math.cos(angle) * 0.5).applyAxisAngle(new Vector3(0, 1, 0), -root.rotation.y).applyMatrix4(root.matrixWorld).y;
  return { struck: at(way + Math.PI), far: at(way), lowest: Math.min(...feet) };
}

function stiff({ reel: _reel, ...def }: RigDef): RigDef {
  return def;
}

function standing(view: ActorView): readonly number[] {
  const { rotation, scale, position } = view.rig.root;
  return [rotation.x, rotation.y, rotation.z, ...scale.toArray(), ...position.toArray()];
}

function level(view: ActorView): boolean {
  const { rotation, scale, position } = view.rig.root;
  return Math.max(Math.abs(rotation.x), Math.abs(rotation.z), Math.abs(scale.y - 1), Math.abs(position.y - FLOOR)) < 0.02;
}

void test('a staggered beast comes off the floor on the side that was struck, whichever way it faces, and never sinks into it', (): void => {
  for (const facing of [0, 1.1, 2.9, -2]) {
    for (const way of EVERY_WAY) {
      const view: ActorView = beast(facing);
      view.hit(WHITE, 1, true, blowToward(way));
      run(view, 0.12, pose(facing));
      const { struck, far, lowest }: ReturnType<typeof heights> = heights(view, way);
      assert.ok(struck > far + 0.1, `${facing} ${way}`);
      assert.ok(lowest > FLOOR - 0.03, `${facing} ${way} ${lowest}`);
      view.dispose();
    }
  }
});

void test('it sags, and stands level again within half a second', (): void => {
  const view: ActorView = beast(0.4);
  view.hit(WHITE, 1, true, blowToward(1));
  run(view, 0.1, pose(0.4));
  assert.ok(view.rig.root.scale.y < 1 - look.sag * 0.6);
  assert.ok(!level(view));
  run(view, 0.4, pose(0.4));
  assert.ok(level(view));
  view.dispose();
});

void test('a blow that does not stagger leaves the body on its feet', (): void => {
  const [view, plain]: readonly [ActorView, ActorView] = [beast(0), beast(0, stiff(spider))];
  for (const each of [view, plain]) {
    each.hit(WHITE, 1, false, blowToward(1));
    run(each, 0.1, pose(0));
  }
  assert.deepEqual(standing(view), standing(plain));
  view.dispose();
  plain.dispose();
});

void test('a stagger from no side, as with less motion asked for, only makes it sag', (): void => {
  const view: ActorView = beast(0);
  view.hit(WHITE, 1, true, null);
  run(view, 0.1, pose(0));
  assert.ok(view.rig.root.scale.y < 1 - look.sag * 0.6);
  assert.ok(Math.abs(view.rig.root.rotation.x) + Math.abs(view.rig.root.rotation.z) < 1e-9);
  view.dispose();
});

void test('a harder blow tips it further, up to the limit', (): void => {
  assert.ok(reelTip(look, 0.4) < reelTip(look, 0.9));
  assert.equal(reelTip(look, 1.25), look.tip);
});

void test('a staggered flyer dips but stays in the air', (): void => {
  const [view, plain]: readonly [ActorView, ActorView] = [beast(0, wasp), beast(0, stiff(wasp))];
  for (const each of [view, plain]) {
    each.hit(WHITE, 1, true, blowToward(1));
    run(each, 0.12, pose(0));
  }
  const { position, rotation, scale } = view.rig.root;
  assert.ok(position.y > FLOOR && position.y < plain.rig.root.position.y);
  assert.ok(Math.hypot(rotation.x, rotation.z) > Math.hypot(plain.rig.root.rotation.x, plain.rig.root.rotation.z) + 0.1);
  assert.equal(scale.y, plain.rig.root.scale.y);
  view.dispose();
  plain.dispose();
});

void test('a body held still in time stays tipped, and a revived one stands', (): void => {
  const view: ActorView = beast(0);
  view.hit(WHITE, 1, true, blowToward(1));
  run(view, 0.1, pose(0));
  const { sag }: RigReel = look;
  run(view, 1, pose(0, { held: true }));
  assert.ok(view.rig.root.scale.y < 1 - sag * 0.5);
  view.die();
  view.revive();
  run(view, DT, pose(0));
  assert.ok(level(view));
  view.dispose();
});

void test('a beast killed while it is held still in its reel lies at its full size', (): void => {
  const view: ActorView = beast(0);
  view.hit(WHITE, 1, true, blowToward(1));
  run(view, 0.1, pose(0));
  view.die();
  run(view, 1, pose(0, { held: true, tempo: 0, deadTime: 0.1 }));
  assert.ok(level(view));
  view.dispose();
});

void test('a rig that names no reel keeps its own view', (): void => {
  const view: ActorView = beast(0, stiff(spider));
  view.hit(WHITE, 1, true, null);
  run(view, 0.1, pose(0));
  assert.ok(level(view));
  view.dispose();
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigTumble } from '../../sim/content/rig-tumble.ts';
import type { RigDef } from '../../sim/content/types.ts';
import { angleBetween } from '../../sim/world/movement.ts';
import { must } from '../../test/support.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { ACTOR, createActorView } from './actor-view.ts';
import type { Blow } from './body-recoil.ts';
import { BODY_TUMBLE, tumbleAt, tumbleSpan, tumbleTurn, tumbling, type TumblePose } from './body-tumble.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import type { Landing } from './fall-dust.ts';

const DT: number = 1 / 60;
const WHITE: Color = new Color(0xffffff);
const EVEN: () => number = (): number => 0.7;
const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true };
const FACING: number = 0.4;
const BLOW: Blow = { x: 1, z: 0, strength: 1 };
const DEATH_TIME: number = 1;

const def: RigDef = must(loadContent().rigs.get('wolf'), 'wolf rig');
const look: RigTumble = must(def.tumble, 'wolf tumble');

function pose(deadTime: number): ActorPose {
  return { pos: { x: 2, z: 5 }, facing: FACING, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime };
}

function beast(): ActorView {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const death: AnimationClip = new AnimationClip('death', DEATH_TIME, []);
  const loaded: LoadedRig = { def, template, clips: { idle, run: idle, gaits: [], hit: [], death: [death], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  const view: ActorView = tumbling(createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, FACING), EVEN);
  view.sync(DT, pose(0), SYNC);
  return view;
}

interface Watched {
  readonly heights: readonly number[];
  readonly landings: readonly Landing[];
}

function fall(view: ActorView, seconds: number): Watched {
  const heights: number[] = [];
  const landings: Landing[] = [];
  for (let time: number = DT; time <= seconds; time += DT) {
    view.sync(DT, pose(time), SYNC);
    heights.push(view.rig.root.position.y);
    const landing: Landing | null = view.landed();
    if (landing !== null) landings.push(landing);
  }
  return { heights, landings };
}

function slain(blow: Blow | null): ActorView {
  const view: ActorView = beast();
  view.hit(WHITE, 1, false, blow);
  view.die(true);
  return view;
}

function lowestEdge(at: TumblePose, reach: number): number {
  const turned: Group = new Group();
  turned.rotation.set(at.pitch, at.yaw, at.roll, 'YXZ');
  const round: readonly number[] = Array.from({ length: 24 }, (_: unknown, index: number): number => (index / 24) * Math.PI * 2);
  return Math.min(...round.map((angle: number): number => at.lift + new Vector3(Math.sin(angle) * reach, 0, Math.cos(angle) * reach).applyEuler(turned.rotation).y));
}

void test('a slain beast is lifted, lands once with dust, bounces and then lies level', (): void => {
  const view: ActorView = slain(BLOW);
  const { heights, landings } = fall(view, 2);
  assert.ok(Math.max(...heights) > look.hop * 0.9);
  assert.equal(landings.length, 1);
  assert.equal(landings[0]?.heading, Math.PI / 2);
  assert.equal(heights.at(-1), 0);
  assert.ok(Math.abs(view.rig.root.rotation.x) < 1e-9 && Math.abs(view.rig.root.rotation.z) < 1e-9);
  view.dispose();
});

void test('the body turns so that its clip throws it the way the blow went, and stays turned', (): void => {
  const view: ActorView = slain(BLOW);
  fall(view, 1);
  const lying: number = view.rig.root.rotation.y;
  assert.ok(Math.abs(angleBetween(lying + must(look.fallsToward, 'heading'), Math.PI / 2)) < 1e-9);
  fall(view, 1);
  assert.equal(view.rig.root.rotation.y, lying);
  view.dispose();
});

void test('a blow from the far side turns the body only as far as it may', (): void => {
  const away: number = FACING + must(look.fallsToward, 'heading') + Math.PI - 0.05;
  assert.equal(Math.abs(tumbleTurn(look, FACING, { x: Math.sin(away), z: Math.cos(away), strength: 1 }, EVEN)), look.spin);
});

void test('a body that falls no way of its own spins either way, less for a weak blow', (): void => {
  const plain: RigTumble = { ...look, fallsToward: null };
  assert.equal(tumbleTurn(plain, 0, BLOW, (): number => 0.2), -look.spin);
  assert.equal(tumbleTurn(plain, 0, { ...BLOW, strength: 0.5 }, EVEN), look.spin / 2);
});

void test('a harder blow lifts the body higher, and no edge of it ever dips under the floor', (): void => {
  const peaks: readonly number[] = [0.4, 0.8, 1.25].map((strength: number): number => {
    const span: number = tumbleSpan(look, DEATH_TIME);
    const poses: readonly TumblePose[] = Array.from({ length: 60 }, (_: unknown, frame: number): TumblePose => tumbleAt({ look, blow: { x: 0.6, z: 0.8, strength }, span, yaw: FACING, turn: 1.2, scale: 1 }, (frame / 60) * (span + BODY_TUMBLE.bounceTime)));
    for (const at of poses) assert.ok(lowestEdge(at, look.reach) > -1e-9);
    return Math.max(...poses.map(({ lift }: TumblePose): number => lift));
  });
  assert.deepEqual(peaks, peaks.toSorted((a: number, b: number): number => a - b));
  assert.ok((peaks[2] ?? 0) > (peaks[0] ?? 0) * 2);
});

void test('a beast that burns to death, or was dead before it was seen, only keels over', (): void => {
  const burnt: ActorView = slain(null);
  const old: ActorView = beast();
  old.hit(WHITE, 1, false, BLOW);
  old.die();
  for (const view of [burnt, old]) {
    const { heights, landings } = fall(view, 1);
    assert.ok(heights.every((height: number): boolean => height === 0));
    assert.equal(landings.length, 0);
    assert.equal(view.rig.root.rotation.y, FACING);
    view.dispose();
  }
});

void test('a body used again stands level where it faces and falls to its own last blow', (): void => {
  const view: ActorView = slain(BLOW);
  fall(view, 0.2);
  view.revive();
  view.sync(DT, pose(0), SYNC);
  assert.equal(view.rig.root.position.y, 0);
  assert.equal(view.rig.root.rotation.y, FACING);
  view.die(true);
  assert.ok(fall(view, 1).heights.every((height: number): boolean => height === 0));
  view.dispose();
});

void test('a rig that names no tumble keeps its own view', (): void => {
  const plain: ActorView = beast();
  const { tumble: _tumble, ...still } = def;
  const bare: ActorView = { ...plain, rig: { ...plain.rig, def: still } };
  assert.equal(tumbling(bare), bare);
  plain.dispose();
});

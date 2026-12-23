import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AnimationAction, Object3D } from 'three';
import { AnimationClip, AnimationMixer, Bone, Group, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three';
import { must } from '../../test/support.ts';
import type { BodyFall, Tumble } from './body-fall.ts';
import { BODY_FALL, createBodyFall, dropShare, fallSpan, fallTurn } from './body-fall.ts';
import type { FallShape } from './fall-shape.ts';
import { fallShape } from './fall-shape.ts';

const DT: number = 1 / 60;
const STAGGER: number = 1.5;
const FLOOR: number = 2.3;
const END: number = 3.5;

interface Figure {
  readonly root: Group;
  readonly hips: Bone;
  readonly head: Bone;
}

function figure(): Figure {
  const root: Group = new Group();
  const hips: Bone = new Bone();
  hips.name = 'pelvis';
  hips.position.set(0, 1, 0);
  const head: Bone = new Bone();
  head.name = 'Head';
  head.position.set(0, 0.7, 0);
  hips.add(head);
  root.add(hips);
  return { root, hips, head };
}

function toppling(name: string, lean: number): AnimationClip {
  const flat: number[] = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), lean).toArray();
  const up: number[] = [0, 0, 0, 1];
  return new AnimationClip(name, END, [
    new VectorKeyframeTrack('pelvis.position', [0, STAGGER, FLOOR, END], [0, 1, 0, 0, 1, 0, 0, 0.15, 0, 0, 0.15, 0]),
    new QuaternionKeyframeTrack('pelvis.quaternion', [0, STAGGER, FLOOR, END], [...up, ...up, ...flat, ...flat]),
  ]);
}

const FORWARD: AnimationClip = toppling('forward', Math.PI / 2);
const BACK: AnimationClip = toppling('back', -Math.PI / 2);

interface Run {
  readonly fall: BodyFall;
  readonly action: AnimationAction;
  readonly mixer: AnimationMixer;
  readonly body: Figure;
}

function felled(yaw: number, blow: { readonly x: number; readonly z: number; readonly strength: number } | null): Run {
  const body: Figure = figure();
  const fall: BodyFall = createBodyFall(body.root, [FORWARD, BACK], body.hips, body.head);
  fall.blame(blow);
  const start = must(fall.begin(yaw, BODY_FALL.height, (): number => 0), 'fall');
  const mixer: AnimationMixer = new AnimationMixer(body.root);
  const action: AnimationAction = mixer.clipAction(start.clip);
  action.play();
  action.time = start.time;
  return { fall, action, mixer, body };
}

function headWorld(root: Object3D, head: Object3D): Vector3 {
  root.updateMatrixWorld(true);
  return head.getWorldPosition(new Vector3());
}

void test('a death clip is read for the moment the knees give, the moment the body is down and which way it lies', (): void => {
  const { root, hips, head } = figure();
  const shape: FallShape = fallShape(root, BACK, hips, head);
  assert.ok(shape.from > STAGGER - 0.15 && shape.from < STAGGER + 0.1, `starts at ${shape.from}`);
  assert.ok(shape.land > shape.from && shape.land <= FLOOR + 0.1, `lands at ${shape.land}`);
  assert.ok(Math.abs(Math.abs(must(shape.heading ?? undefined, 'heading')) - Math.PI) < 1e-6);
  assert.ok(Math.abs(must(fallShape(root, FORWARD, hips, head).heading ?? undefined, 'heading')) < 1e-6);
});

void test('a body killed from the front falls on its back and one killed from behind falls on its face', (): void => {
  assert.equal(felled(0, { x: 0, z: -1, strength: 1 }).action.getClip(), BACK);
  assert.equal(felled(0, { x: 0, z: 1, strength: 1 }).action.getClip(), FORWARD);
  assert.equal(felled(Math.PI, { x: 0, z: 1, strength: 1 }).action.getClip(), BACK);
});

void test('the body is on the floor well inside a second, lying along the blow', (): void => {
  for (const [x, z] of [[0, -1], [0.6, -0.8], [-0.6, -0.8], [0.6, 0.8], [1, 0], [-1, 0]] as const) {
    const { fall, action, mixer, body } = felled(0, { x, z, strength: 1 });
    let landedAt: number | null = null;
    let last: Tumble | null = null;
    for (let age: number = DT; age < 1.6; age += DT) {
      last = must(fall.step(DT, action) ?? undefined, 'tumble');
      mixer.update(DT);
      if (fall.landed() !== null) landedAt = age;
    }
    assert.ok(must(landedAt ?? undefined, 'landing') <= BODY_FALL.longest + DT);
    const turn: readonly [number, number, number] = must(last ?? undefined, 'tumble').turn;
    body.root.rotation.set(turn[0], turn[1], turn[2], 'YXZ');
    const lies: Vector3 = headWorld(body.root, body.head).sub(body.hips.getWorldPosition(new Vector3()));
    assert.ok(lies.y < 0.05);
    assert.ok((lies.x * x + lies.z * z) / lies.length() > 0.99, `lies along ${lies.x}, ${lies.z} for ${x}, ${z}`);
    assert.ok(Math.abs(turn[0]) + Math.abs(turn[2]) < 1e-6);
    assert.equal(must(last ?? undefined, 'tumble').lift, 0);
  }
});

void test('the drop gathers speed, and the body tips along the blow before it lands', (): void => {
  assert.ok(dropShare(0.25) < 0.25 && dropShare(0.5) - dropShare(0.25) < dropShare(1) - dropShare(0.75));
  assert.equal(dropShare(1), 1);
  const { fall, action } = felled(0, { x: 1, z: 0, strength: 1 });
  let tipped: number = 0;
  for (let count: number = 0; count < 15; count += 1) {
    const turn: readonly [number, number, number] = must(fall.step(DT, action) ?? undefined, 'tumble').turn;
    tipped = Math.max(tipped, turn[0] * Math.sin(turn[1]) - turn[2] * Math.cos(turn[1]));
  }
  assert.ok(tipped > 0.2);
});

void test('a held frame does not move the fall, and a body with no blow keeps its heading', (): void => {
  const { fall, action } = felled(0.4, null);
  const before: Tumble = must(fall.step(0, action) ?? undefined, 'tumble');
  assert.ok(Math.abs(before.turn[0]) < 1e-9 && Math.abs(before.turn[2]) < 1e-9 && before.turn[1] === 0.4);
  assert.equal(before.lift, 0);
  for (let count: number = 0; count < 60; count += 1) fall.step(DT, action);
  assert.equal(must(fall.step(DT, action) ?? undefined, 'tumble').turn[1], 0.4);
  fall.reset();
  assert.equal(fall.step(DT, action), null);
});

void test('a bigger body takes longer to come down and a blow from the side never spins it round', (): void => {
  const { root, hips, head } = figure();
  const shape: FallShape = fallShape(root, BACK, hips, head);
  assert.ok(fallSpan(shape, null, 3) > fallSpan(shape, null, BODY_FALL.height));
  assert.ok(Math.abs(fallTurn(shape, 0, { x: 1, z: 0 })) <= Math.PI / 2 + 1e-6);
  const { fall, action } = felled(0, { x: 1, z: 0, strength: 1 });
  let yaw: number = 0;
  for (let count: number = 0; count < 60; count += 1) yaw = must(fall.step(DT, action) ?? undefined, 'tumble').turn[1];
  assert.ok(Math.abs(yaw) <= BODY_FALL.turnMost + 1e-9);
});

void test('two kinds of body that share a death clip each land the way their own bones lie', (): void => {
  const upright: Figure = figure();
  const crooked: Figure = figure();
  crooked.head.position.set(0.7, 0.1, 0);
  const landings: number[] = [upright, crooked].map((body: Figure): number => {
    const fall: BodyFall = createBodyFall(body.root, [BACK], body.hips, body.head);
    const start = must(fall.begin(0, BODY_FALL.height, (): number => 0), 'fall');
    fall.step(END, new AnimationMixer(body.root).clipAction(start.clip));
    return must(fall.landed() ?? undefined, 'landing').heading;
  });
  assert.ok(Math.abs(Math.abs(landings[0] ?? 0) - Math.PI) < 1e-6);
  assert.ok(Math.abs((landings[1] ?? 0) - Math.atan2(0.7, -0.1)) < 1e-6);
});

void test('a body with no hips or head to read keeps its own death clip', (): void => {
  const { root } = figure();
  assert.equal(createBodyFall(root, [BACK], null, null).begin(0, 1, (): number => 0), null);
});

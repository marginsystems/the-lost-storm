import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Bone, BoxGeometry, Group, Mesh, Quaternion, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { cornersOf, createHeldDrop, depthBelow, droppedShape, HELD_DROP, type DroppedShape, type HeldDrop } from './held-drop.ts';

const DT: number = 1 / 60;
const FLOOR: number = 0.4;
const LONG: number = 180;

interface Armed {
  readonly root: Group;
  readonly hand: Bone;
  readonly holder: Group;
}

function armed(): Armed {
  const root: Group = new Group();
  root.position.set(3, FLOOR, -2);
  root.scale.setScalar(1.2);
  const hand: Bone = new Bone();
  hand.position.set(0.4, 1.1, 0.1);
  root.add(hand);
  const holder: Group = new Group();
  holder.position.set(0.02, 0.05, 0);
  const shaft: Mesh = new Mesh(new BoxGeometry(0.05, 1.2, 0.05));
  const head: Mesh = new Mesh(new BoxGeometry(0.5, 0.3, 0.3));
  head.position.y = 0.6;
  holder.add(shaft, head);
  hand.add(holder);
  return { root, hand, holder };
}

function corners(holder: Group): Vector3[] {
  holder.updateWorldMatrix(true, true);
  return holder.children.flatMap((child: Object3D): Vector3[] => cornersOf(child).map((point: Vector3): Vector3 => point.applyMatrix4(child.matrixWorld)));
}

function lowest(points: readonly Vector3[]): number {
  return Math.min(...points.map((point: Vector3): number => point.y));
}

function dropped(body: Armed, blow: { readonly x: number; readonly z: number; readonly strength: number } | null = null, each: (frame: number) => void = (): void => undefined): HeldDrop {
  const drop: HeldDrop = createHeldDrop();
  drop.blame(blow);
  drop.begin([body.holder]);
  for (let frame: number = 0; frame < LONG; frame++) {
    body.hand.position.y = Math.max(0.15, body.hand.position.y - 0.02);
    body.hand.rotation.x += frame < 40 ? 0.03 : 0;
    drop.step(DT, FLOOR);
    each(frame);
  }
  return drop;
}

void test('a maul held upright by a dead hand ends up lying on the floor', (): void => {
  const body: Armed = armed();
  const drop: HeldDrop = dropped(body);
  const points: readonly Vector3[] = corners(body.holder);
  assert.ok(drop.resting());
  assert.ok(Math.abs(lowest(points) - FLOOR) < 0.01, `lowest ${lowest(points)}`);
  assert.ok(Math.max(...points.map((point: Vector3): number => point.y)) < FLOOR + 0.5);
});

void test('both ends of it touch the floor, the thin handle as well as the head', (): void => {
  const body: Armed = armed();
  dropped(body);
  const shaft: readonly Vector3[] = corners(body.holder).slice(0, 24);
  assert.ok(lowest(shaft) - FLOOR < 0.03, `handle ${lowest(shaft) - FLOOR}`);
});

void test('it stays in the hand until the grip gives way, then never jumps and never goes through the floor', (): void => {
  const body: Armed = armed();
  const rest: Vector3 = body.holder.position.clone();
  let last: readonly Vector3[] = corners(body.holder);
  dropped(body, { x: 1, z: 0, strength: 1 }, (frame: number): void => {
    if ((frame + 1) * DT < HELD_DROP.release - DT) assert.ok(body.holder.position.distanceTo(rest) < 1e-6);
    const points: readonly Vector3[] = corners(body.holder);
    if (frame * DT > HELD_DROP.release + DT) assert.ok(lowest(points) > FLOOR - 0.02, `frame ${frame} at ${lowest(points)}`);
    points.forEach((point: Vector3, index: number): void => assert.ok(point.distanceTo(must(last[index], 'an earlier corner')) < 0.25, `frame ${frame} moved ${point.distanceTo(must(last[index], 'an earlier corner'))}`));
    last = points;
  });
});

void test('it is thrown the way the blow went', (): void => {
  const still: Armed = armed();
  const struck: Armed = armed();
  dropped(still);
  dropped(struck, { x: 1, z: 0, strength: 1 });
  const middle = (body: Armed): number => corners(body.holder).reduce((sum: number, point: Vector3): number => sum + point.x, 0) / corners(body.holder).length;
  assert.ok(middle(struck) > middle(still) + 0.1);
});

void test('once it lies still it stays put while the body goes on settling', (): void => {
  const body: Armed = armed();
  const drop: HeldDrop = dropped(body);
  const before: readonly Vector3[] = corners(body.holder);
  body.hand.rotation.z += 0.4;
  drop.step(DT, FLOOR);
  corners(body.holder).forEach((point: Vector3, index: number): void => assert.ok(point.distanceTo(must(before[index], 'an earlier corner')) < 1e-6));
});

void test('it goes down with a body that sinks into the floor', (): void => {
  const body: Armed = armed();
  const drop: HeldDrop = dropped(body);
  for (let sunk: number = 0.05; sunk <= 0.5; sunk += 0.05) {
    drop.step(DT, FLOOR - sunk);
    assert.ok(Math.abs(lowest(corners(body.holder)) - (FLOOR - sunk)) < 0.01);
  }
});

void test('a body that gets back up has it in hand again', (): void => {
  const body: Armed = armed();
  const position: Vector3 = body.holder.position.clone();
  const turn: Quaternion = body.holder.quaternion.clone();
  dropped(body).reset();
  assert.ok(body.holder.position.distanceTo(position) < 1e-9);
  assert.ok(body.holder.quaternion.angleTo(turn) < 1e-6);
  assert.ok(Math.abs(body.holder.scale.x - 1) < 1e-9);
});

void test('a model is measured once, and a hand holding nothing drops nothing', (): void => {
  const { holder } = armed();
  const shape: DroppedShape = must(droppedShape(holder), 'a shape');
  assert.equal(droppedShape(holder), shape);
  assert.ok(depthBelow(shape, new Quaternion(), new Vector3(1, 1, 1)) > 0.6);
  assert.equal(droppedShape(new Group()), null);
});

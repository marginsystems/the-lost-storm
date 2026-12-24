import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { radians, type Soup } from './mage-cloth-shape.ts';
import { aimAt, facing, HOOD_HEAD, HOOD_TURN, reshaped, settled, turning, wallAlong, type HoodRoom } from './mage-hood-fit.ts';
import type { Shares } from './mage-worn-parts.ts';

const ROOM: HoodRoom = { wider: 0.2, higher: 0.01 };
const NECK: Shares = new Map<string, number>([['DEF-spine.006', 0.6], ['DEF-shoulder.L', 0.3], ['DEF-spine.003', 0.1]]);

function ball(radius: number): Soup {
  const at = (turn: number, lift: number): readonly number[] => [Math.sin(radians(turn)) * Math.cos(radians(lift)) * radius, HOOD_HEAD.middle + Math.sin(radians(lift)) * radius, HOOD_HEAD.back + Math.cos(radians(turn)) * Math.cos(radians(lift)) * radius];
  const corners: number[] = [];
  for (let turn: number = 0; turn < 360; turn += 10) for (let lift: number = -90; lift < 90; lift += 10) corners.push(...at(turn, lift), ...at(turn + 10, lift), ...at(turn + 10, lift + 10), ...at(turn, lift), ...at(turn + 10, lift + 10), ...at(turn, lift + 10));
  return { corners: Float64Array.from(corners) };
}

function total(shares: Shares): number {
  return [...shares.values()].reduce((sum: number, share: number): number => sum + share, 0);
}

void test('a hood gets wider and higher over her head and fuller at the back of its rim, and keeps its face opening', (): void => {
  assert.deepEqual(reshaped(new Vector3(0.05, 1.47, 0.02), ROOM).toArray().map((value: number): number => Number(value.toFixed(6))), [0.06, 1.48, 0.02]);
  for (const at of [new Vector3(0.08, 1.33, 0.06), new Vector3(0.07, 1.25, 0.08), new Vector3(0, 1.24, 0)]) assert.ok(reshaped(at, ROOM).distanceTo(at) < 1e-12, at.toArray().join());
  const rim: Vector3 = reshaped(new Vector3(0, 1.25, -0.11), ROOM);
  assert.ok(rim.z < -0.128 && rim.x === 0 && rim.y === 1.25, rim.toArray().join());
});

void test('the light on a reshaped hood follows its new surface', (): void => {
  const step: number = 1e-5;
  for (const at of [new Vector3(0.06, 1.42, -0.04), new Vector3(0.03, 1.28, -0.09), new Vector3(0.09, 1.3, 0.03)]) {
    const normal: Vector3 = new Vector3(at.x, 0.03, at.z).normalize();
    const side: Vector3 = new Vector3(0, 1, 0).cross(normal).normalize();
    const up: Vector3 = normal.clone().cross(side);
    const moved = (way: Vector3): Vector3 => reshaped(at.clone().addScaledVector(way, step), ROOM).sub(reshaped(at, ROOM)).normalize();
    const light: Vector3 = facing(at, normal, ROOM);
    assert.ok(Math.abs(light.length() - 1) < 1e-9);
    assert.ok(Math.abs(light.dot(moved(side))) < 1e-3 && Math.abs(light.dot(moved(up))) < 1e-3, at.toArray().join());
    assert.ok(light.dot(normal) > 0.7);
  }
});

void test('the cloth turns with her shoulders at the rim, with her head at the top, and a little at a time between them', (): void => {
  const follow = turning((): Shares => NECK);
  const rim: Shares = follow(new Vector3(0.1, HOOD_TURN.shoulders - 0.01, 0));
  assert.deepEqual([...rim.keys()], ['DEF-shoulder.L', 'DEF-spine.003']);
  assert.ok(Math.abs((rim.get('DEF-shoulder.L') ?? 0) - 0.75) < 1e-12);
  assert.deepEqual([...follow(new Vector3(0.1, 1.37, 0))], [['DEF-spine.006', 1]]);
  let before: Shares = rim;
  for (let height: number = 1.23; height < 1.4; height += 0.001) {
    const now: Shares = follow(new Vector3(0.1, height, 0));
    assert.ok(Math.abs(total(now) - 1) < 1e-9, `${height}`);
    for (const joint of new Set<string>([...before.keys(), ...now.keys()])) assert.ok(Math.abs((now.get(joint) ?? 0) - (before.get(joint) ?? 0)) < 0.05, `${joint} at ${height}`);
    before = now;
  }
});

void test('cloth that only ever held her head keeps holding it when there is no shoulder to hold', (): void => {
  assert.deepEqual([...turning((): Shares => new Map<string, number>([['DEF-spine.006', 1]]))(new Vector3(0, 1.2, 0))], [['DEF-spine.006', 1]]);
});

void test('hair settles inside a wall and is left alone where it has room or there is no wall', (): void => {
  const gap = { gap: 0.003, ease: 0.008 };
  assert.equal(settled(0.05, 0.1, gap), 0.05);
  assert.equal(settled(0.2, Infinity, gap), 0.2);
  let before: number = 0;
  for (let far: number = 0.05; far < 0.3; far += 0.001) {
    const now: number = settled(far, 0.1, gap);
    assert.ok(now < 0.097 && now >= before, `${far}`);
    before = now;
  }
});

void test('the nearest wall counts, on a line from the middle of her head', (): void => {
  const aim = aimAt(new Vector3(0.05, 1.44, 0.01));
  assert.deepEqual(aim.from.toArray(), [0, HOOD_HEAD.middle, HOOD_HEAD.back]);
  const both: Soup = { corners: Float64Array.from([...ball(0.12).corners, ...ball(0.1).corners]) };
  assert.ok(Math.abs(wallAlong(both, aim) - 0.1) < 0.001, `${wallAlong(both, aim)}`);
  assert.equal(wallAlong({ corners: new Float64Array() }, aim), Infinity);
  assert.deepEqual(aimAt(new Vector3(0, 1.3, HOOD_HEAD.back)).way.toArray(), [0, 1, 0]);
});

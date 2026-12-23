import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import { noseOf, shotTail, solidShot, TAIL_LOOKS } from './shot-bodies.ts';
import type { Landing, SpentPose, SpentShot, SpentShots } from './spent-shots.ts';
import { createSpentShots, landingOf, SPENT_SHOTS, spentPose, staysAfter } from './spent-shots.ts';

const NOSE: number = noseOf('quarrel');
const FRAME: number = 1 / 60;

function tipOf(pose: SpentPose): { readonly up: number; readonly along: number } {
  return { up: pose.up - NOSE * Math.sin(pose.pitch), along: pose.along + NOSE * Math.cos(pose.pitch) };
}

function shotOn(parent: Group, solid: boolean = true, landing: Landing = solid ? 'floor' : 'body'): SpentShot {
  const white: Color = new Color(1, 1, 1);
  const mesh: Group = new Group();
  const tail = shotTail(TAIL_LOOKS.quarrel, { color: white, hot: white, cool: white }, 1);
  const bolt = solid ? solidShot('quarrel', white) : null;
  mesh.add(tail.mesh);
  if (bolt !== null) mesh.add(bolt);
  parent.add(mesh);
  return { mesh, solid: bolt, tail, tailLength: 2, size: 1, nose: NOSE, drop: 0.3, landing };
}

void test('a wall, a body, the end of the flight and a flight cut short are told apart, and only a pointed shot stays behind', (): void => {
  assert.equal(landingOf({ hit: true, blocked: true, cutShort: true }), 'wall');
  assert.equal(landingOf({ hit: true, blocked: false, cutShort: true }), 'body');
  assert.equal(landingOf({ hit: false, blocked: false, cutShort: false }), 'floor');
  assert.equal(landingOf({ hit: false, blocked: false, cutShort: true }), 'air');
  assert.equal(staysAfter('quarrel', 'wall'), true);
  assert.equal(staysAfter('quarrel', 'body'), false);
  assert.equal(staysAfter('stone', 'floor'), false);
});

void test('a shot whose flight is cut short shrinks away where it is, whatever it is made of', (): void => {
  assert.equal(staysAfter('stone', 'air'), true);
  assert.equal(spentPose('air', 0, NOSE, 1.2, false).size, 1);
  const half: SpentPose = spentPose('air', SPENT_SHOTS.tailTime / 2, NOSE, 1.2, false);
  assert.ok(half.size > 0.2 && half.size < 0.8 && half.up === 0 && half.along === 0);
  assert.equal(spentPose('air', SPENT_SHOTS.tailTime, NOSE, 1.2, false).size, 0);
});

void test('a bolt that comes down starts exactly where its flight ended and digs its point into the floor', (): void => {
  const start: SpentPose = spentPose('floor', 0, NOSE, 0.3, false);
  assert.ok(Math.abs(start.pitch) < 1e-9 && Math.abs(start.up) < 1e-9 && Math.abs(start.along) < 1e-9);
  assert.equal(start.size, 1);
  const rest: SpentPose = spentPose('floor', 1, NOSE, 0.3, true);
  assert.ok(rest.pitch > 0.3);
  assert.ok(tipOf(rest).up < -0.3, 'the point is under the floor');
  assert.ok(rest.up + NOSE * Math.sin(rest.pitch) > -0.3, 'the feathers are above it');
});

void test('a bolt in a wall leaves its shaft outside', (): void => {
  const rest: SpentPose = spentPose('wall', 1, NOSE, 1.2, true);
  assert.ok(rest.along < 0);
  assert.ok(tipOf(rest).along > 0 && tipOf(rest).along < NOSE);
  assert.ok(Math.abs(rest.up) < 0.1);
});

void test('it shivers and settles, holds still for reduced motion, and never jumps as it sinks away', (): void => {
  const late: number = Math.abs(spentPose('wall', 1.2, NOSE, 0, false).pitch - spentPose('wall', 1.2, NOSE, 0, true).pitch);
  assert.ok(late < 0.002);
  let widest: number = 0;
  let before: SpentPose = spentPose('floor', 0, NOSE, 0.3, true);
  for (let age: number = FRAME; age < SPENT_SHOTS.stay + SPENT_SHOTS.sink + FRAME; age += FRAME) {
    const now: SpentPose = spentPose('floor', age, NOSE, 0.3, true);
    widest = Math.max(widest, before.size - now.size);
    before = now;
  }
  assert.equal(before.size, 0);
  assert.ok(widest < 0.08, `${widest}`);
});

void test('the tail draws in after the shot has landed, and everything is cleared once the bolt is gone', (): void => {
  const parent: Group = new Group();
  const spent: SpentShots = createSpentShots();
  spent.keep(shotOn(parent));
  spent.keep(shotOn(parent, false));
  spent.update(FRAME, false);
  assert.equal(spent.count, 2);
  spent.update(SPENT_SHOTS.tailTime, false);
  assert.equal(spent.count, 1);
  spent.update(SPENT_SHOTS.stay + SPENT_SHOTS.sink, false);
  assert.equal(spent.count, 0);
  assert.equal(parent.children.length, 0);
});

void test('one bolt too many makes the oldest sink early instead of vanishing', (): void => {
  const parent: Group = new Group();
  const spent: SpentShots = createSpentShots();
  for (let index: number = 0; index <= SPENT_SHOTS.kept; index += 1) spent.keep(shotOn(parent));
  spent.update(FRAME, false);
  assert.equal(spent.count, SPENT_SHOTS.kept + 1);
  spent.update(SPENT_SHOTS.sink, false);
  assert.equal(spent.count, SPENT_SHOTS.kept);
  spent.clear();
  assert.equal(parent.children.length, 0);
});

void test('a shot cut short in the air takes no bolt out of the floor', (): void => {
  const parent: Group = new Group();
  const spent: SpentShots = createSpentShots();
  for (let index: number = 0; index < SPENT_SHOTS.kept; index += 1) spent.keep(shotOn(parent));
  for (let index: number = 0; index < 3; index += 1) spent.keep(shotOn(parent, true, 'air'));
  spent.update(SPENT_SHOTS.sink + FRAME, false);
  assert.equal(spent.count, SPENT_SHOTS.kept);
  spent.keep(shotOn(parent));
  spent.update(SPENT_SHOTS.sink + FRAME, false);
  assert.equal(spent.count, SPENT_SHOTS.kept);
  spent.clear();
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { angleBetween } from '../../sim/world/movement.ts';
import type { ActorPose, SyncOptions } from './actor-pose.ts';
import { strideTurn, type StrideTurn } from './stride-turn.ts';

const SYNC: SyncOptions = { rise: 1, floor: 0, turnRate: 22, seen: true, runningLean: true };
const HERO: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'stride', gait: 6, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };

void test('an interrupted retreat turns into the blow and keeps that guard until a dodge or fresh stride', (): void => {
  for (const hz of [30, 60, 120]) {
    const dt: number = 1 / hz;
    const reeling: ActorPose = { ...HERO, gait: 0, motion: 'knocked', knockTime: 0.5, recoilBearing: 2.75 };
    const steer = strideTurn(1);
    let yaw: number = 0;
    for (let n: number = 0; n < hz * 0.35; n++) {
      const next = steer.advance(yaw, reeling, SYNC, false, dt);
      assert.ok(next >= yaw && next - yaw <= 13.01 * dt);
      yaw = next;
    }
    assert.ok(yaw > 2.7);
    const still: ActorPose = { ...HERO, motion: 'still', gait: 0 };
    for (let n: number = 0; n < hz; n++) yaw = steer.advance(yaw, still, SYNC, true, dt);
    assert.equal(yaw, reeling.recoilBearing);
    assert.ok(steer.advance(yaw, HERO, SYNC, true, dt) < yaw);
    steer.attack(0.36, 0, true);
    const dodge: ActorPose = { ...still, motion: 'dash', busy: true, facing: 2.95 };
    const first: number = steer.advance(yaw, dodge, SYNC, false, dt);
    assert.ok(first > yaw && first < 2.8);
    assert.equal(strideTurn(1).advance(0, reeling, { ...SYNC, reducePhysiqueMotion: true }, false, dt), 0);
  }
});

void test('running quarter and half turns gather speed, slow into the target and have no overshoot', (): void => {
  for (const hz of [30, 60, 120, 144]) {
    for (const facing of [Math.PI / 2, -Math.PI / 2, Math.PI, -Math.PI]) {
      const steer: StrideTurn = strideTurn(1);
      const dt: number = 1 / hz;
      let heading: number = 0;
      let fastest: number = 0;
      for (let i: number = 0; i < hz; ++i) {
        const yaw: number = steer.advance(heading, { ...HERO, facing }, SYNC, true, dt);
        const turn: number = angleBetween(heading, yaw) * Math.sign(facing);
        assert.ok(turn >= 0 && Math.abs(yaw) <= Math.abs(facing));
        if (i === 0) assert.ok(turn < 3 * dt);
        fastest = Math.max(fastest, turn / dt);
        heading = yaw;
      }
      assert.equal(heading, facing);
      assert.ok(fastest > 9 && fastest <= 13.01);
    }
  }
});

void test('a roll turns while low and keeps its new facing through the stand, then yields to a strike', (): void => {
  for (const hz of [30, 60, 120]) {
    const steer: StrideTurn = strideTurn(1);
    const dt: number = 1 / hz;
    let yaw: number = 0;
    steer.attack(0.36, 0, true);
    for (let i: number = 1; i <= hz; ++i) {
      const time: number = i * dt;
      const busy: boolean = time < 0.48;
      const actor: ActorPose = { ...HERO, gait: 0, busy, motion: time < 0.36 ? 'dash' : 'still', pos: { x: 0, z: 5.5 * Math.min(1, time / 0.36) } };
      const after: number = steer.advance(yaw, actor, { ...SYNC, look: busy ? { x: 0, z: -2 } : null }, !busy, dt);
      const turned: number = angleBetween(yaw, after);
      assert.ok(turned >= 0 && turned / dt < 13);
      if (time < 0.18) assert.equal(after, 0);
      if (time > 0.58) assert.equal(after, Math.PI);
      yaw = after;
    }
    steer.attack(0.075);
    const strike: ActorPose = { ...HERO, busy: true, motion: 'still' };
    for (const step of [0.025, 0.03, 0.02]) yaw = steer.advance(yaw, strike, SYNC, false, step);
    assert.ok(Math.abs(yaw) < 1e-6);
  }
});

void test('a roll without a threat, or with reduced motion, keeps the dash direction', (): void => {
  for (const reduced of [true, false]) {
    const steer: StrideTurn = strideTurn(1);
    const options: SyncOptions = { ...SYNC, reducePhysiqueMotion: reduced, look: reduced ? { x: -1, z: 0 } : null };
    steer.attack(0.36, 0, true);
    let yaw: number = 0;
    for (let i: number = 0; i < 40; i++) yaw = steer.advance(yaw, { ...HERO, gait: 0, busy: true, facing: Math.PI / 2, motion: 'dash' }, options, false, 1 / 60);
    assert.equal(yaw, Math.PI / 2);
  }
});

void test('a backwards dodge avoids a launch snap and does not switch targets while planting', (): void => {
  const steer: StrideTurn = strideTurn(1);
  steer.attack(0.36, 0, true);
  let yaw: number = Math.PI;
  for (let n: number = 1; n <= 45; n++) {
    const pose: ActorPose = { ...HERO, gait: 0, busy: n < 29, motion: n < 22 ? 'dash' : 'still' };
    const after: number = steer.advance(yaw, pose, { ...SYNC, look: n < 17 ? { x: 0, z: -2 } : { x: 3, z: 0 } }, !pose.busy, 1 / 60);
    assert.ok(Math.abs(angleBetween(yaw, after)) * 60 < 16);
    yaw = after;
  }
  assert.equal(yaw, Math.PI);
  const aim = steer.advance(yaw, { ...HERO, motion: 'still', gait: 0, facing: 2 }, SYNC, true, 1 / 60);
  assert.ok(aim < yaw && aim > 3);
});

void test('a roll facing the enemy resumes on the waypoint without turning back to the old dash heading', (): void => {
  for (const hz of [30, 60, 120]) {
    const steer: StrideTurn = strideTurn(1);
    const dt: number = 1 / hz;
    steer.attack(0.36, 0, true);
    let yaw: number = 0;
    const roll: ActorPose = { ...HERO, motion: 'dash', busy: true, gait: 0, facing: Math.PI / 2 };
    for (let i: number = 0; i < hz; i++) {
      const landing: ActorPose = i * dt < 0.36 ? roll : { ...roll, motion: 'still', busy: false };
      yaw = steer.advance(yaw, landing, { ...SYNC, look: { x: -3, z: 0 } }, false, dt);
    }
    assert.ok(Math.abs(angleBetween(yaw, -Math.PI / 2)) < 1e-5);
    const target: number = -Math.PI / 4;
    for (let frame: number = 1; frame <= hz; frame++) {
      const facing: number = Math.max(target, Math.PI / 2 - frame * 11 * dt);
      const pose: ActorPose = { ...HERO, facing, nextStep: { x: -1, z: 1 } };
      const next: number = steer.advance(yaw, pose, SYNC, true, dt);
      assert.ok(angleBetween(yaw, next) >= -1e-5 && angleBetween(yaw, next) <= 13.01 * dt);
      assert.ok(angleBetween(next, target) >= -1e-5);
      yaw = next;
    }
    assert.equal(yaw, target);
    assert.ok(steer.advance(yaw, { ...HERO, nextStep: { x: -1, z: 1 } }, SYNC, true, dt) > target);
  }
});

void test('a short sword approach turns throughout the windup and lands on the intended bearing', (): void => {
  const turn = strideTurn(1);
  const dt: number = 1 / 60;
  const facing: number = 1.29;
  const wind: number = 0.0894;
  turn.attack(wind);
  let yaw: number = 0;
  for (let i: number = 1; i <= Math.ceil(wind / dt); i++) {
    const arcLeft: number = Math.max(0, wind - i * dt);
    const next = turn.advance(yaw, { ...HERO, facing, arcLeft, busy: true, motion: 'still' }, SYNC, false, dt);
    assert.ok(next > yaw && next - yaw < dt * 15);
    yaw = next;
  }
  assert.ok(Math.abs(yaw - facing) < 1e-6);
});

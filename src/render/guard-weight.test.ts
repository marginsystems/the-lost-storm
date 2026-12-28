import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, type Object3D, Quaternion, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { createBodyRecoil, type BodyRecoil } from './body-recoil.ts';
import { guardWeight, type GuardWeight } from './guard-weight.ts';

const SCALE = 1.38;

interface Foot {
  readonly ankle: Bone;
  readonly ball: Bone;
}

interface Guard {
  readonly root: Group;
  readonly mantle: Bone;
  readonly weapon: Bone;
  readonly left: Foot;
  readonly right: Foot;
  readonly recoil: BodyRecoil;
  readonly response: GuardWeight | null;
}

function joint(parent: Object3D, name: string, x: number, y: number, z: number): Bone {
  const child = new Bone();
  child.name = name;
  child.position.set(x, y, z);
  parent.add(child);
  return child;
}

function position(node: Object3D): Vector3 {
  return node.getWorldPosition(new Vector3());
}

function guard(yaw: number, fitted: boolean = true): Guard {
  const root = new Group();
  root.rotation.y = yaw;
  root.scale.setScalar(SCALE);
  const leg = (side: string, sign: number): Foot => {
    const thigh = joint(root, 'thigh_' + side, 0.16 * sign, 0.98, 0.3 * sign);
    const knee = joint(thigh, 'calf_' + side, 0, -0.43, 0.2);
    const ankle = joint(knee, 'foot_' + side, 0, -0.43, -0.2);
    return { ankle, ball: joint(ankle, 'ball_' + side, 0, -0.07, 0.16) };
  };
  const left = leg('l', 1);
  const right = leg('r', -1);
  const chest = joint(root, 'spine_03', 0, 1.4, 0);
  const mantle = joint(chest, 'EnemyMantle', 0, 0.1, -0.07);
  const arm = joint(chest, 'upperarm_r', -0.23, 0.04, 0);
  const weapon = joint(arm, 'blade', 0, -0.45, 1.4);
  const response = fitted ? must(guardWeight(root, SCALE), 'dial') : null;
  const recoil = createBodyRecoil({ chest: [chest], arms: [arm], head: undefined }, response);
  return { root, mantle, weapon, left, right, recoil, response };
}

void test('a reversing cut rocks the unloaded heel about its planted toe and the dial catches up with the shoulders', (): void => {
  for (const hz of [30, 60, 120]) {
    for (const yaw of [0, 1.13, -2.4]) {
      const body = guard(yaw);
      const plain = guard(yaw, false);
      const { left, right, mantle } = body;
      const start = position(left.ankle);
      const planted = position(left.ball);
      const support = position(right.ankle);
      const blow = { x: -Math.sin(yaw), z: -Math.cos(yaw), strength: 0.12, deflection: 0.65 };
      body.recoil.strike(blow);
      plain.recoil.strike(blow);
      let peak: number = 0;
      let lag: number = 0;
      let rebound: number = 0;
      for (let i: number = 0; i < hz; ++i) {
        for (const fighter of [body, plain]) {
          fighter.recoil.step(1 / hz);
          fighter.recoil.apply(yaw);
          fighter.response?.apply(0);
        }
        assert.ok(position(body.weapon).distanceTo(position(plain.weapon)) < 1e-8);
        assert.ok(position(body.root).equals(position(plain.root)));
        assert.ok(position(left.ball).distanceTo(planted) < 1e-7);
        assert.ok(left.ball.getWorldQuaternion(new Quaternion()).angleTo(plain.left.ball.getWorldQuaternion(new Quaternion())) < 1e-6);
        if (i / hz < 0.18) assert.ok(position(right.ankle).distanceTo(support) < 1e-7);
        peak = Math.max(peak, position(left.ankle).y - start.y);
        lag = Math.max(lag, mantle.rotation.x);
        rebound = Math.min(rebound, mantle.rotation.x);
        assert.ok(mantle.quaternion.angleTo(new Quaternion()) <= 0.097);
      }
      assert.ok(peak > 0.016 && peak < 0.045);
      assert.ok(lag > 0.015 && rebound < -0.005);
      assert.ok(mantle.quaternion.equals(new Quaternion()));
      assert.ok(position(left.ankle).distanceTo(start) < 1e-7);
    }
  }
});

void test('a glancing hit, an airborne step and a reused body leave no residual heel or dial correction', (): void => {
  const { left, right, mantle, recoil, response } = guard(0);
  const blow = { x: 0, z: 1, strength: 0.18 };
  const planted = position(right.ankle);
  const other = position(left.ankle);
  const check = (): void => {
    assert.ok(mantle.quaternion.equals(new Quaternion()));
    assert.ok(position(right.ankle).equals(planted));
    assert.ok(position(left.ankle).equals(other));
  };
  recoil.strike(blow);
  recoil.step(0.04);
  recoil.apply(0);
  response?.apply(0);
  check();
  recoil.strike({ ...blow, deflection: 0.9 });
  recoil.step(0.04);
  recoil.apply(0);
  check();
  recoil.step(0.04);
  recoil.apply(0);
  response?.apply(0);
  assert.ok(position(right.ankle).y > planted.y + 0.01);
  assert.ok(position(left.ankle).equals(other));
  recoil.reset();
  recoil.step(0.02);
  recoil.apply(0);
  response?.apply(0);
  check();
});

void test('the returning guard clears both boots on a raised floor and restores the authored pose', (): void => {
  const { left, right, response } = guard(1.1);
  const weight = must(response, 'weight');
  const floor: number = 0.13;
  const at = [position(left.ball), position(right.ball)];
  for (let i: number = 0; i < 3; ++i) {
    weight.apply(floor);
    for (const [index, foot] of [left, right].entries()) {
      const start = must(at[index], 'start');
      const raised = position(foot.ball);
      assert.ok(raised.y > floor && raised.y < floor + 0.04);
      assert.ok(Math.hypot(raised.x - start.x, raised.z - start.z) < 1e-6);
    }
    weight.restore();
    assert.ok(position(left.ball).equals(must(at[0], 'left')));
    assert.ok(position(right.ball).equals(must(at[1], 'right')));
  }
});

void test('a stance crossing under the guard never transfers the same hit onto the other heel', (): void => {
  const { root, left, right, recoil, response } = guard(0);
  recoil.strike({ x: 0, z: -1, strength: 0.12, deflection: 0.8 });
  recoil.step(0.04);
  recoil.apply(0);
  response?.apply(0);
  assert.ok(position(left.ankle).y > 0.12 * SCALE);
  recoil.step(0.04);
  root.rotation.y = Math.PI;
  const support: Vector3 = position(right.ankle);
  recoil.apply(Math.PI);
  response?.apply(0);
  assert.ok(position(right.ankle).equals(support));
});

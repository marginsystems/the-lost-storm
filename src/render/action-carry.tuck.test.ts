import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type AnimationAction, AnimationClip, AnimationMixer, Bone, Group, Vector3 } from 'three';
import { createActionCarry, type ActionCarry } from './action-carry.ts';
import type { RigClipSet } from './character-loader.ts';

const LAND = { low: 0.41, raw: 1.02, turn: 0.94, strike: 1.24, span: 0.16, tolerance: 1e-6 } as const;

interface Landing {
  readonly carry: ActionCarry;
  readonly action: AnimationAction;
  readonly hips: Bone;
  readonly arm: Bone;
  readonly locks: readonly (readonly [Bone, Bone])[];
}

function bone(name: string, parent: Bone | Group, y: number): Bone {
  const joint = new Bone();
  joint.name = name;
  joint.position.y = y;
  parent.add(joint);
  return joint;
}

function landing(name: string): Landing {
  const hips = new Bone();
  hips.name = 'DEF-spine';
  hips.position.y = LAND.raw;
  const arm = new Bone();
  arm.name = 'DEF-forearmR';
  const model = new Group().add(hips, arm);
  const chest = bone('DEF-spine004', hips, 0.48);
  const head = bone('DEF-spine006', chest, 0.2);
  const locks = [
    [bone('DEF-hair_stranda001', model, LAND.raw + 0.78), head],
    [bone('DEF-breastL', model, LAND.raw + 0.46), chest],
    [bone('DEF-pelvisR', model, LAND.raw - 0.05), hips],
  ] as const;
  const mixer = new AnimationMixer(model);
  const idle = new AnimationClip('idle', 1, []);
  const roll = new AnimationClip(name, 1, []);
  const clips: RigClipSet = {
    idle, run: idle, hit: [], death: [], rise: null, gaits: [], unarmed: null, stances: new Map(),
    actions: new Map([['roll', { clip: roll, impactTime: 0.85 }]]),
  };
  const carry = createActionCarry({ model, mixer, clips });
  const action = mixer.clipAction(roll).play();
  action.time = 0.94;
  carry.step(1 / 60, true);
  hips.position.y = LAND.low;
  arm.rotation.z = LAND.turn;
  return { carry, action, hips, arm, locks };
}

function offset([lock, parent]: readonly [Bone, Bone]): Vector3 {
  return parent.worldToLocal(lock.getWorldPosition(new Vector3()));
}

void test('separate hair and body anchors stay seated through a bent landing and a second interruption', (): void => {
  const { carry, action, hips, locks } = landing('mage_dodge_roll');
  hips.rotation.x = LAND.turn;
  assert.ok(carry.begin(LAND.span));
  action.stop();
  hips.rotation.x = 0;
  hips.position.y = LAND.strike;
  for (const [lock] of locks) lock.position.y += LAND.strike - LAND.raw;
  const roots = locks.map((pair: readonly [Bone, Bone]): readonly [readonly [Bone, Bone], Vector3] => [pair, offset(pair)]);
  for (const dt of [0, 1 / 60, 1 / 30, 0, 1 / 60, LAND.span]) {
    carry.step(dt, true);
    for (const [pair, at] of roots) assert.ok(offset(pair).distanceTo(at) < LAND.tolerance);
    if (dt === 1 / 30) assert.ok(carry.begin(LAND.span));
    carry.restore();
    for (const [pair, at] of roots) assert.ok(offset(pair).distanceTo(at) < LAND.tolerance);
  }
});

void test('the counter starts from the displayed tuck once and a second interruption keeps the blended pose', (): void => {
  for (const hz of [30, 60, 120]) {
    const { carry, action, hips, arm } = landing('mage_dodge_roll');
    const wrist = arm.quaternion.clone();
    assert.ok(carry.begin(LAND.span));
    action.stop();
    hips.position.y = LAND.strike;
    arm.quaternion.identity();
    carry.step(0, true);
    assert.equal(hips.position.y, LAND.low);
    assert.ok(arm.quaternion.angleTo(wrist) < LAND.tolerance);
    carry.restore();
    assert.equal(hips.position.y, LAND.strike);
    carry.step(1 / hz, true);
    const shown = hips.position.y;
    assert.ok(shown > LAND.low && shown < LAND.strike);
    const blended = arm.quaternion.clone();
    assert.ok(carry.begin(LAND.span));
    carry.restore();
    carry.step(0, true);
    assert.equal(hips.position.y, shown);
    assert.ok(arm.quaternion.angleTo(blended) < LAND.tolerance);
    carry.restore();
    carry.step(LAND.span, true);
    assert.equal(hips.position.y, LAND.strike);
    assert.ok(Math.abs(arm.rotation.z) < LAND.tolerance);
  }
});

void test('a dive, completed landing or inactive roll does not carry an unrelated correction', (): void => {
  for (const state of ['dive', 'finished', 'disabled', 'stopped', 'fading', 'weightless']) {
    const { carry, action, hips, arm } = landing(state === 'dive' ? 'Roll' : 'mage_dodge_roll');
    if (state === 'finished') hips.position.y = LAND.raw;
    if (state === 'disabled') action.enabled = false;
    if (state === 'stopped') action.stop();
    if (state === 'fading') action.setEffectiveWeight(0.2);
    if (state === 'weightless') action.setEffectiveWeight(0);
    assert.ok(carry.begin(LAND.span));
    hips.position.y = LAND.strike;
    arm.quaternion.identity();
    carry.step(0, true);
    assert.equal(hips.position.y, LAND.raw);
    assert.ok(Math.abs(arm.rotation.z) < LAND.tolerance);
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type AnimationAction, AnimationClip, AnimationMixer, Bone, BoxGeometry, Group, Mesh, SkinnedMesh, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import type { BladeRig } from './blade-sampler.ts';
import type { HeroClearance } from './hero-clearance.ts';
import { mageRollClearance } from './mage-roll-clearance.ts';

const FLOOR = 2.45;
const UP = new Vector3(0, 1, 0);
const def = must(loadContent().rigs.get('hero_mage'), 'Mage');

interface StaffPose {
  readonly tuck: HeroClearance;
  readonly action: AnimationAction;
  readonly hand: Bone;
  readonly holder: Group;
  readonly elbow: Bone;
  readonly shoulder: Bone;
  readonly hips: Bone;
  readonly weights: number[];
  readonly height: () => number;
}

function tucked(scale: number, yaw: number, butt: number = 0.648): StaffPose {
  const root = new Group();
  root.rotation.y = yaw;
  root.position.set(1.3, FLOOR, -7);
  root.scale.setScalar(scale);
  const hips = new Bone();
  hips.name = 'DEF-spine';
  hips.position.y = 0.31;
  const shoulder = new Bone();
  shoulder.name = 'DEF-upper_armR';
  shoulder.position.set(-0.11, 0.66, 0.16);
  const elbow = new Bone();
  elbow.name = 'DEF-forearmR';
  elbow.position.set(-0.13, -0.07, 0.13);
  const hand = new Bone();
  hand.name = 'DEF-handR';
  hand.position.set(-0.03, -0.16, -0.16);
  const holder = new Group();
  holder.quaternion.setFromUnitVectors(UP, new Vector3(0.31, -0.88, 0.37).normalize());
  holder.scale.setScalar(0.75);
  const pole = new Mesh(new BoxGeometry(0.04, 1.152 + butt, 0.04));
  pole.position.y = (1.152 - butt) / 2;
  holder.add(pole);
  hand.add(holder);
  elbow.add(hand);
  shoulder.add(elbow);
  const coat = new SkinnedMesh();
  coat.name = 'mantle_leather';
  const weights: number[] = [0.11, 0.63];
  coat.morphTargetInfluences = weights;
  root.add(hips, shoulder, coat);
  const rig: BladeRig = { root, model: root, def, inHands: (): Group[] => [holder] };
  const mixer = new AnimationMixer(root);
  const action = mixer.clipAction(new AnimationClip('mage_dodge_roll', 1, [])).play();
  action.time = 0.923;
  const tuck = must(mageRollClearance(rig, scale), 'tuck');
  tuck.start(action);
  const height = (): number => holder.localToWorld(new Vector3(0, 1.152, 0)).y - FLOOR;
  return { tuck, action, hand, holder, elbow, shoulder, hips, weights, height };
}

void test('the Mage turns a long staff around the forearm while the hand keeps its socket', (): void => {
  for (const scale of [0.81, 1.32]) for (const yaw of [-2.2, 0.5]) {
    const { tuck, holder, hand, elbow, shoulder, hips, weights, height } = tucked(scale, yaw);
    const grip = holder.position.clone();
    const socket = holder.quaternion.clone();
    const palm = hand.position.clone();
    const wrist = hand.quaternion.clone();
    const arm = elbow.quaternion.clone();
    const upper = shoulder.quaternion.clone();
    const seat = hips.getWorldPosition(new Vector3());
    const buried = height();
    assert.ok(buried < -0.2 * scale);
    for (let i: number = 0; i < 3; i++) {
      tuck.apply(FLOOR, true);
      assert.ok(height() > 0.1 * scale);
      assert.ok(elbow.quaternion.angleTo(arm) > 0.3);
      assert.ok(hand.quaternion.angleTo(wrist) < 0.7);
      assert.ok(hand.position.equals(palm) && holder.position.equals(grip) && holder.quaternion.equals(socket));
      assert.ok(hips.getWorldPosition(new Vector3()).equals(seat));
      assert.ok(weights[0] !== undefined && weights[0] > 1);
      tuck.restore();
      assert.ok(hand.quaternion.equals(wrist) && elbow.quaternion.equals(arm) && shoulder.quaternion.equals(upper));
      assert.equal(height(), buried);
      assert.deepEqual(weights, [0.11, 0.63]);
    }
  }
});

void test('the hem follows the rise into the counter without carrying the old wrist turn or repeating the lift', (): void => {
  for (const release of ['rise', 'strike', 'interrupt']) {
    const { tuck, action, hips, hand, weights } = tucked(1, 0);
    const wrist = hand.quaternion.clone();
    tuck.apply(FLOOR, true);
    tuck.restore();
    const counter = action.getMixer().clipAction(new AnimationClip('cast', 1, [])).play();
    counter.time = 0.06;
    tuck.start(counter);
    tuck.apply(FLOOR, true);
    assert.ok(weights[0] !== undefined && weights[0] > 1);
    assert.ok(hand.quaternion.equals(wrist));
    tuck.restore();
    if (release === 'rise') hips.position.y = 1;
    else if (release === 'strike') counter.time = 0.31;
    else tuck.start(null);
    tuck.apply(FLOOR, true);
    assert.deepEqual(weights, [0.11, 0.63]);
    hips.position.y = 0.31;
    counter.time = 0.06;
    tuck.apply(FLOOR, true);
    assert.deepEqual(weights, [0.11, 0.63]);
  }
});

void test('a short hilt, covered figure, cancelled roll and reduced cloth motion keep their source pose', (): void => {
  const blade = tucked(1, 0, 0.1);
  const low = blade.height();
  blade.tuck.apply(FLOOR, true);
  assert.equal(blade.height(), low);
  const { tuck, action, weights, height } = tucked(1, 0);
  const buried = height();
  tuck.apply(FLOOR, false);
  assert.equal(height(), buried);
  action.setEffectiveWeight(0);
  tuck.apply(FLOOR, true);
  assert.equal(height(), buried);
  action.setEffectiveWeight(1);
  weights.fill(0);
  tuck.apply(FLOOR, true);
  assert.deepEqual(weights, [0, 0]);
  tuck.start(null);
  tuck.restore();
  tuck.apply(FLOOR, true);
  assert.equal(height(), buried);
});

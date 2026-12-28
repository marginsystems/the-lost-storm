import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BoxGeometry, Group, Mesh, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { heldBlade, type Blade, type BladeRig } from './blade-sampler.ts';
import { slamBlade, type SlamBlade } from './slam-blade.ts';

const content = loadContent();
const keeper = must(content.monsters.get('timekeeper_gatekeeper'), 'Reckoner');
const SCALE: number = keeper.scale;
const FLOOR: number = 2.6;
const def = must(content.rigs.get(keeper.rig), 'Reckoner rig');

interface Blow {
  readonly rig: BladeRig;
  readonly arm: Bone;
  readonly hand: Bone;
  readonly foot: Bone;
  readonly blade: Blade;
  readonly slam: SlamBlade;
}

function downswing(yaw: number): Blow {
  const root = new Group();
  root.rotation.y = yaw;
  root.position.set(21, FLOOR, 25);
  root.scale.set(1.02, 0.99, 1.04).multiplyScalar(SCALE);
  const arm = new Bone();
  arm.name = 'upperarm_r';
  arm.position.set(-0.2, 0.8, 0.49);
  const hand = new Bone();
  hand.name = 'hand_r';
  hand.position.set(0, -0.58, -0.05);
  arm.add(hand);
  const foot = new Bone();
  foot.position.x = -0.18;
  root.add(arm, foot);
  const holder = new Group();
  holder.position.set(0, -0.1, 0.12);
  holder.scale.setScalar(def.scale);
  holder.rotation.x = 0.78;
  const edge = new Mesh(new BoxGeometry(0.03, 0.01, 0.96));
  edge.position.z = 0.48;
  holder.add(edge);
  hand.add(holder);
  const rig: BladeRig = { root, model: root, def, inHands: (): Group[] => [holder] };
  return { rig, arm, hand, foot, blade: must(heldBlade(rig), 'steel'), slam: must(slamBlade(rig, SCALE), 'grip') };
}

function above({ holder, tip }: Blade, point: Vector3 = tip): number {
  return holder.localToWorld(point.clone()).y - FLOOR;
}

void test('a leaping charged strike catches the paving on the first recovery tick, rebounds and scrapes without shifting the socket or boots', (): void => {
  for (const hz of [30, 60, 120]) for (const yaw of [-2.6, 0.08, 1.75]) {
    const { arm, hand, foot, blade, slam } = downswing(yaw);
    const shoulder = arm.quaternion.clone();
    const wrist = hand.quaternion.clone();
    const socket = blade.holder.position.clone();
    const grip = hand.position.clone();
    const plant = foot.getWorldPosition(new Vector3());
    const buried: number = above(blade);
    assert.ok(buried < -0.9, `unconstrained tip ${buried}`);
    slam.apply(FLOOR, 0.995, 1 / hz, true);
    assert.ok(above(blade) > 0.1);
    let peak: number = 0;
    for (let frame: number = 0; frame < hz / 2; frame++) {
      slam.restore();
      assert.ok(arm.quaternion.equals(shoulder) && hand.quaternion.equals(wrist));
      slam.apply(FLOOR, undefined, 1 / hz, true);
      const height: number = above(blade);
      peak = Math.max(peak, height);
      assert.ok(height > 0 && height < 0.065);
      if (frame === 0 || frame > hz / 5) assert.ok(height < 0.02);
      assert.ok(above(blade, blade.hilt) > 0.15);
      assert.ok(hand.quaternion.angleTo(wrist) < 0.1);
      assert.ok(arm.quaternion.angleTo(shoulder) > 0.3);
      assert.ok(hand.position.equals(grip) && blade.holder.position.equals(socket));
      assert.ok(foot.getWorldPosition(new Vector3()).equals(plant));
    }
    assert.ok(peak > 0.05);
    slam.restore();
    assert.equal(above(blade), buried);
  }
});

void test('a grounded strike, hidden pose or detached blade never steers the arm', (): void => {
  const { rig, blade, slam } = downswing(0);
  const original: number = above(blade);
  for (const leap of [undefined, -0.1, undefined]) {
    slam.apply(FLOOR, leap, 1 / 60, true);
    assert.equal(above(blade), original);
  }
  slam.apply(FLOOR, 0.99, 1 / 60, false);
  assert.equal(above(blade), original);
  blade.holder.removeFromParent();
  const free: number = above(blade);
  slam.apply(FLOOR, undefined, 1 / 60, true);
  assert.equal(above(blade), free);
  assert.equal(slamBlade(rig, SCALE), null);
});

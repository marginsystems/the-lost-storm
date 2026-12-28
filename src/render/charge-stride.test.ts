import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, Group, Quaternion, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';
import { dummy, offset, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { startSkill } from '../../sim/world/skills.ts';
import { poseOf } from './actor-pose.ts';
import { chargeStride } from './charge-stride.ts';

void test('only a ground charge carries a run length, measured from the actual reach', (): void => {
  for (const name of ['hart_gore', 'thunder_charge', 'reckoner_step']) {
    const world = shapeArena([]);
    const attacker = dummy(world, offset(0, -5));
    const skill = shapeSkill(name);
    attacker.facing = 0;
    startSkill(world, attacker, skill, { x: 0, z: 5 });
    const action = must(attacker.action, 'attacking');
    const pose = poseOf(attacker, null);
    if (name === 'reckoner_step') assert.equal(pose.chargeDistance, undefined);
    else assert.ok(Math.abs(must(pose.chargeDistance, 'charge') - action.travelLeft) < 1e-6);
  }
});

void test('a charging animal keeps its headbutt, plants the hooves at impact and gives up the entire stride on interruption', (): void => {
  const root = new Group();
  const body = new Bone();
  const head = new Bone();
  const hoof = new Bone();
  body.name = 'Body';
  head.name = 'Head';
  hoof.name = 'FrontUpperLegL';
  root.add(body);
  body.add(head, hoof);
  head.rotation.x = 0.55;
  const lower = head.quaternion.clone();
  const run = new AnimationClip('Gallop', 1, [
    new VectorKeyframeTrack('Body.position', [0, 1], [0, 0.1, 0, 0, 0.3, 0]),
    new QuaternionKeyframeTrack('FrontUpperLegL.quaternion', [0, 1], [0, 0, 0, 1, 1, 0, 0, 0]),
    new QuaternionKeyframeTrack('Head.quaternion', [0, 1], [0, 0, 0, 1, 1, 0, 0, 0]),
  ]);
  const stride = must(chargeStride(root, run, [{ clip: run, groundSpeed: 3 }]), 'charge stride');
  for (const reduced of [true, false]) {
    for (const t of [-0.5, 0.35, 0.75, 1]) {
      stride.apply(t, 5, reduced);
      const running: boolean = t > 0 && t < 1;
      assert.equal(body.position.y > 0, running && !reduced);
      assert.equal(hoof.quaternion.x > 0, running);
      assert.ok(head.quaternion.equals(lower));
      stride.restore();
      assert.ok(hoof.quaternion.equals(new Quaternion()));
      assert.equal(body.position.y, 0);
    }
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, PropertyBinding, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { createActionCarry } from './action-carry.ts';

const content = loadContent();
const WINDUP: number = 0.19;
const STEP: number = 1 / 60;
const TOLERANCE: number = 1e-6;

void test('a departing grip preserves the displayed bone scale until the incoming hand takes the weapon', (): void => {
  const arm = new Bone();
  const hand = new Bone();
  hand.position.y = 0.32;
  arm.add(hand);
  const tip = new Vector3(0, 1.25, 0);
  const model = new Group().add(arm);
  const carry = createActionCarry({ model });
  const from = new Vector3(1.03, 0.94, 1.04);
  arm.scale.copy(from);
  carry.step(STEP, true);
  const contact: Vector3 = hand.localToWorld(tip.clone());
  assert.ok(carry.begin(WINDUP, new Vector3()));
  arm.scale.setScalar(1);
  carry.step(0, true);
  assert.ok(hand.localToWorld(tip.clone()).distanceTo(contact) < TOLERANCE);
  carry.restore();
  assert.ok(Math.abs(arm.scale.y - 1) < TOLERANCE);
  carry.step(WINDUP / 2, true);
  assert.ok(arm.scale.y > from.y && arm.scale.y < 1);
  carry.restore();
  carry.step(WINDUP / 2, true);
  assert.equal(arm.scale.y, 1);
});

for (const hero of content.player.heroes) {
  void test(`${hero.id} brings the shoulder around ahead of the hand and reaches the authored contact pose`, (): void => {
    const def = must(content.rigs.get(hero.rig), 'hero');
    const arm = new Bone();
    arm.name = PropertyBinding.sanitizeNodeName(must(def.bodyParts['arms']?.[0], 'upper arm'));
    const hand = new Bone();
    hand.name = PropertyBinding.sanitizeNodeName(must(def.sockets['hand_r'], 'hand').bone);
    arm.add(hand);
    const model = new Group().add(arm);
    const carry = createActionCarry({ model, def });
    carry.step(STEP, true);
    assert.ok(carry.begin(WINDUP, undefined, true));
    arm.rotation.y = hand.rotation.y = 1;
    carry.step(WINDUP / 2, true);
    assert.ok(arm.rotation.y > hand.rotation.y + 0.04);
    assert.ok(hand.rotation.y > 0.2);
    carry.restore();
    carry.step(WINDUP / 2, true);
    assert.ok(Math.abs(arm.rotation.y - 1) < TOLERANCE);
    assert.ok(Math.abs(hand.rotation.y - 1) < TOLERANCE);
  });
}

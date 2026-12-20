import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, PropertyBinding } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { bodyJoints, type BodyJoints } from './body-joints.ts';
import { createRunningLean, type RunningLean } from './running-lean.ts';

const content: Content = loadContent();

for (const [rig, torso, head] of [['hero_man', 'spine_03', 'Head'], ['hero_mage', 'DEF-spine.004', 'DEF-spine.006']] as const) {
  void test(`${rig} drives its upper chest forward on launch and braces when slowing down`, (): void => {
    const def: RigDef = must(content.rigs.get(rig), rig);
    const root: Group = new Group();
    const chest: Bone = new Bone();
    const skull: Bone = new Bone();
    chest.name = PropertyBinding.sanitizeNodeName(torso);
    skull.name = PropertyBinding.sanitizeNodeName(head);
    root.add(chest);
    chest.add(skull);
    const joints: BodyJoints = bodyJoints(root, def.bodyParts);
    assert.equal(joints.upperChest, chest);
    const pose: RunningLean = createRunningLean(must(joints.upperChest, torso));
    const step = (speed: number): void => {
      pose.restore();
      pose.apply(true, speed, 0, 0, 1 / 60);
    };
    for (let frame: number = 0; frame < 10; frame += 1) step(2.6 + frame * 0.4);
    assert.ok(chest.rotation.x > 0.1);
    for (let frame: number = 0; frame < 30; frame += 1) step(6.4);
    for (let frame: number = 0; frame < 10; frame += 1) step(6 - frame * 0.6);
    assert.ok(chest.rotation.x < -0.04);
    pose.restore();
    assert.equal(Math.abs(chest.rotation.x), 0);
  });
}

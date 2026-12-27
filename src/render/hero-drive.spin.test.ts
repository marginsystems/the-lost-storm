import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, Quaternion } from 'three';
import { createHeroDrive, type HeroDrive } from './hero-drive.ts';

void test('a direct spin cancel eases the shoulders into a cut through windup without delaying contact', (): void => {
  const neutral: Quaternion = new Quaternion();
  const contact: number = 0.14;
  const first: number = 1 / 30;
  const turn = (leavingSpin: boolean): number => {
    const root: Group = new Group();
    const upperChest: Bone = new Bone();
    root.add(upperChest);
    const drive: HeroDrive = createHeroDrive({ upperChest, head: undefined });
    drive.start('attack', contact, 0.2, leavingSpin);
    drive.step(first, 0, 0, false, true);
    const load: number = upperChest.quaternion.angleTo(neutral);
    drive.restore();
    drive.step(contact - first, 0, 0, false, true);
    assert.ok(upperChest.quaternion.angleTo(neutral) < 1e-6);
    drive.restore();
    drive.step(first, 0, 0, false, true);
    assert.ok(upperChest.quaternion.angleTo(neutral) > 0.1);
    return load;
  };
  const carried: number = turn(true);
  assert.ok(carried > 0 && carried < turn(false) / 2);
});

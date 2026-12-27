import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, Quaternion, Vector3, type Object3D } from 'three';
import { createHeroDrive, type HeroDrive } from './hero-drive.ts';

function bone(parent: Object3D, name: string, x: number, y: number, z: number): Bone {
  const joint: Bone = new Bone();
  joint.name = name;
  joint.position.set(x, y, z);
  parent.add(joint);
  return joint;
}

function socket(joint: Bone): Vector3 {
  return joint.getWorldPosition(new Vector3());
}

function relative(parent: Bone, joint: Bone): Vector3 {
  return parent.worldToLocal(socket(joint));
}

for (const flat of [false, true]) {
  void test(`the ${flat ? 'mage' : 'swordsman'} carries the shoulders and both hands through the arc without moving the planted foot`, (): void => {
    const root: Group = new Group();
    root.rotation.y = 1.28;
    root.position.set(3, 1, -4);
    root.scale.setScalar(1.2);
    const foot: Bone = bone(root, 'foot', 0.2, 0, 0);
    const rib: Bone = bone(root, flat ? 'DEF-spine003' : 'spine_03', 0, 1, 0);
    const upperChest: Bone = flat ? bone(rib, 'DEF-spine004', 0, 0.25, 0) : rib;
    const head: Bone = bone(upperChest, 'head', 0, 0.2, 0);
    const arms: Bone[] = ['L', 'R'].map((side: string): Bone => {
      const x: number = side === 'L' ? 0.18 : -0.18;
      const shoulder: Bone = bone(flat ? root : rib, 'DEF-shoulder' + side, x, flat ? 1.2 : 0.2, 0);
      return bone(flat ? root : shoulder, 'DEF-upper_arm' + side, flat ? x : 0, flat ? 1.16 : -0.04, 0);
    });
    const hands: Bone[] = arms.map((arm: Bone): Bone => bone(arm, 'hand', 0, 0, 0.51));
    const hair: Bone = bone(flat ? root : head, 'DEF-hair_stranda001', 0.1, flat ? 1.42 : 0, -0.19);
    const roots: Vector3 = relative(head, hair);
    const planted: Vector3 = socket(foot);
    const drive: HeroDrive = createHeroDrive({ upperChest, head });
    for (const animation of ['attack', 'attack_b', 'slam', 'cast', 'shoot']) {
      const grips: Vector3[] = hands.map((hand: Bone): Vector3 => relative(rib, hand));
      const rest: Vector3[] = hands.map(socket);
      drive.start(animation, 0.2, 0.25);
      for (const dt of [0.12, 0.08, 0.055]) {
        drive.restore();
        drive.step(dt, root.rotation.y, 0, false, true);
        assert.ok(socket(foot).equals(planted));
        assert.ok(relative(head, hair).distanceTo(roots) < 1e-6);
        hands.forEach((hand: Bone, index: number): void => {
          const grip: Vector3 | undefined = grips[index];
          const home: Vector3 | undefined = rest[index];
          assert.ok(grip !== undefined && home !== undefined);
          assert.ok(relative(rib, hand).distanceTo(grip) < 1e-6);
          if (dt === 0.08) assert.ok(socket(hand).distanceTo(home) < 1e-6);
          else assert.ok(socket(hand).distanceTo(home) > 0.02);
        });
      }
      drive.restore();
      hands.forEach((hand: Bone, index: number): void => assert.deepEqual(socket(hand), rest[index]));
    }
  });
}

void test('interrupted turns yield to a flinch, rejoin at the held clip phase and give spin the whole pose', (): void => {
  const upperChest: Bone = bone(new Group(), 'spine', 0, 1, 0);
  const drive: HeroDrive = createHeroDrive({ upperChest, head: undefined });
  const neutral: Quaternion = new Quaternion();
  const advance = (dt: number, acting: boolean, enabled: boolean = true): Quaternion => {
    drive.restore();
    drive.step(dt, 0, 0, false, acting, enabled);
    return upperChest.quaternion.clone();
  };
  drive.start('attack', 0.4, 0.22);
  const gathered: Quaternion = advance(0.21, true);
  assert.ok(gathered.angleTo(neutral) > 0.24);
  assert.ok(advance(0, false).angleTo(gathered) < 1e-6);
  assert.ok(advance(0.12, false).angleTo(neutral) < 0.01);
  assert.ok(advance(0, true).angleTo(neutral) < 0.01);
  assert.ok(advance(0.09, true).angleTo(neutral) > 0.12);
  assert.ok(advance(0.1, true).angleTo(neutral) < 1e-6);
  assert.ok(advance(0.06, true).angleTo(neutral) > 0.16);
  assert.ok(advance(0, false, false).equals(neutral));
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Bone, Group, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { hunterCoat } from './hunter-coat.ts';
import { mageRollClearance } from './mage-roll-clearance.ts';
import { mantleCut } from './mantle-pattern.ts';

const BONES = ['DEF-spine', 'DEF-spine001', 'DEF-spine003', 'DEF-shoulderL', 'DEF-shoulderR', 'DEF-upper_armL', 'DEF-upper_armR', 'DEF-thighL', 'DEF-thighR'];

function joint(name: string): Bone {
  const bone = new Bone();
  bone.name = name;
  return bone;
}

void test('the Mage fans both leather tails across the floor until the rising sweep can take their weight', (): void => {
  const def = must(loadContent().rigs.get('hero_mage'), 'Mage');
  const root = new Group();
  const skeleton = new Skeleton(BONES.map(joint));
  const hips = must(skeleton.getBoneByName('DEF-spine'), 'seat');
  const arm = must(skeleton.getBoneByName('DEF-upper_armR'), 'arm');
  arm.add(joint('DEF-forearmR').add(joint('DEF-handR')));
  hips.position.y = 0.81;
  root.add(...skeleton.bones);
  const cut = must(mantleCut(def.id, skeleton), 'coat');
  const mesh = new SkinnedMesh(hunterCoat(cut));
  mesh.name = 'mantle_leather';
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(skeleton);
  const target = must(mesh.geometry.morphAttributes.position?.[2], 'gathered tails');
  let left: number = 0;
  let right: number = 0;
  for (let i: number = 0; i < target.count; i++) {
    left = Math.min(left, target.getX(i));
    right = Math.max(right, target.getX(i));
    if (mesh.geometry.getAttribute('position').getY(i) > 0.9) assert.equal(Math.hypot(target.getX(i), target.getY(i), target.getZ(i)), 0);
  }
  assert.ok(left < -0.16 && right > 0.16);
  const motion = must(mesh.morphTargetInfluences, 'fold');
  const foldedWeight = (): number => must(motion[2], 'fold weight');
  const tuck = must(mageRollClearance({ root, model: root, def }, 1), 'roll');
  const action = new AnimationMixer(root).clipAction(new AnimationClip('mage_dodge_roll', 1, [])).play();
  const point = new Vector3();
  const lowest = (): number => {
    let low: number = Infinity;
    for (let i: number = 0; i < mesh.geometry.getAttribute('position').count; i++) {
      const height: number = mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).y;
      low = Math.min(low, height - root.position.y);
    }
    return low;
  };
  root.position.set(1, 2.2, -4);
  root.rotation.y = -1.2;
  root.scale.setScalar(def.scale);
  hips.position.y = 0.412;
  hips.rotation.set(-0.49, 0, 0.05);
  root.updateMatrixWorld(true);
  motion[0] = 0.1;
  motion[1] = 0.33;
  const buried = lowest();
  assert.ok(buried < -0.16);
  action.time = 0.727;
  tuck.start(action);
  tuck.apply(root.position.y, true);
  assert.ok(lowest() >= 0);
  const folded = foldedWeight();
  assert.ok(folded > 0.97);
  tuck.restore();
  assert.equal(lowest(), buried);
  motion[0] = 0.31;
  action.time = 0.68;
  tuck.apply(root.position.y, true);
  assert.ok(motion[0] < 0.15);
  tuck.restore();
  assert.equal(motion[0], 0.31);
  motion[0] = 0.1;
  action.time = 0.727;
  action.setEffectiveWeight(0.5);
  tuck.apply(root.position.y, true);
  assert.equal(foldedWeight(), folded / 2);
  tuck.restore();
  action.setEffectiveWeight(1);
  action.time = 0.55;
  tuck.apply(root.position.y, true);
  assert.equal(foldedWeight(), 0);
  tuck.restore();
  hips.position.y = 0.29;
  action.time = 0.87;
  tuck.apply(root.position.y, true);
  const landing = foldedWeight();
  assert.ok(landing > 0 && landing < folded);
  assert.ok(motion[0] > 0.1 && motion[0] < 1);
  tuck.restore();
  motion[1] = -0.67;
  tuck.apply(root.position.y, true);
  assert.ok(foldedWeight() > landing);
  tuck.restore();
  assert.deepEqual(motion, [0.1, -0.67, 0]);
  motion[1] = 0.33;
  const counter = action.getMixer().clipAction(new AnimationClip('cast', 1, [])).play();
  counter.time = 0.04;
  tuck.start(counter);
  tuck.apply(root.position.y, true);
  assert.equal(foldedWeight(), landing);
  tuck.restore();
  hips.position.y = 0.81;
  tuck.apply(root.position.y, true);
  assert.deepEqual(motion, [0.1, 0.33, 0]);
  tuck.restore();
  tuck.start(action);
  action.time = 0.727;
  motion.fill(0);
  tuck.apply(root.position.y, true);
  assert.deepEqual(motion, [0, 0, 0]);
});

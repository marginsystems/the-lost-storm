import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Bone, BoxGeometry, Group, Mesh, MeshBasicMaterial, Quaternion, Vector3, type Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { createSwordReach, type SwordReach } from './sword-reach.ts';

const def = must(loadContent().rigs.get('hero_man'), 'warrior');

function joint(parent: Object3D, name: string, x: number, y: number, z: number): Bone {
  const bone = new Bone();
  bone.name = name;
  bone.position.set(x, y, z);
  parent.add(bone);
  return bone;
}

interface Fighter {
  readonly root: Group;
  readonly hips: Bone;
  readonly spine: Bone;
  readonly shoulder: Bone;
  readonly elbow: Bone;
  readonly hand: Bone;
  readonly holder: Group;
  readonly blade: Mesh<BoxGeometry, MeshBasicMaterial>;
  readonly reach: SwordReach;
}

function fighter(height: number): Fighter {
  const root = new Group();
  const hips = joint(root, 'pelvis', 0, height, 0);
  const spine = joint(hips, 'spine_01', 0, 0.1, 0);
  const shoulder = joint(spine, 'upperarm_r', -0.23, 0.27, 0.42);
  const elbow = joint(shoulder, 'lowerarm_r', 0.015, -0.19, 0.26);
  const hand = joint(elbow, 'hand_r', 0.09, 0.16, 0.27);
  const holder = new Group();
  const blade = new Mesh(new BoxGeometry(0.035, 0.09, 1.16), new MeshBasicMaterial());
  blade.position.z = 0.58;
  holder.add(blade);
  hand.add(holder);
  const reach = must(createSwordReach({ def, root, model: root, inHands: (): Object3D[] => [holder] }, 1), 'swing');
  return { root, hips, spine, shoulder, elbow, hand, holder, blade, reach };
}

void test('the close finisher carries the tip above its target before descending and clears its arm on recovery', (): void => {
  for (const hz of [30, 60, 120]) {
    const { root, shoulder, elbow, hand, holder, blade, reach } = fighter(0.89);
    const clip = new AnimationMixer(root).clipAction(new AnimationClip('Sword_Combo_C', 2, [])).play();
    const windup: number = 0.2;
    const frames: number = windup * hz;
    const edge: Vector3 = new Vector3();
    const rest = new Quaternion();
    const heights: number[] = [];
    reach.start(clip, windup, 0.25);
    for (let i: number = 1; i <= frames; ++i) {
      reach.apply(1 / hz, 0, 0, 1.84, true);
      heights.push(holder.localToWorld(edge.set(0, 0, 1.16)).y);
      reach.restore();
      assert.ok([shoulder, elbow, hand].every((bone: Bone): boolean => bone.quaternion.equals(rest)));
    }
    const raised = must(heights.at(frames / 2 - 1), 'raised');
    const down = must(heights.at(-1), 'contact');
    assert.ok(raised > down + 0.5);
    assert.ok(Math.abs(down - 1.2) < 0.07);
    blade.geometry.dispose();
    blade.material.dispose();
  }
});

void test('a fading reverse carries the blade high into the next cut and releases it on interruption', (): void => {
  for (const hz of [30, 60, 120]) for (const finish of [true, false]) {
    const { root, holder, blade, reach } = fighter(0.89);
    const mixer = new AnimationMixer(root);
    const previous = mixer.clipAction(new AnimationClip('Sword_Combo_B', 1.56, [])).play();
    const edge = (): Vector3 => holder.localToWorld(new Vector3(0, 0, 1.16));
    const rest = edge();
    reach.start(previous, 0.1, 0.16);
    for (let i: number = 0; i < hz * 0.3; ++i) {
      reach.apply(1 / hz, 0, 0, 1.7, true);
      reach.restore();
    }
    previous.enabled = false;
    reach.apply(1 / hz, 0, 0, 0, true, true, true);
    const raised = edge();
    assert.ok(raised.y > rest.y + 0.6);
    assert.equal(reach.feet.weight, 0);
    reach.restore();
    assert.ok(edge().distanceTo(rest) < 1e-6);
    const next = mixer.clipAction(new AnimationClip(finish ? 'Sword_Combo_C' : 'Cast', 2, [])).play();
    reach.start(next, 0.2, 0.2);
    reach.apply(0, 0, 0, 1.7, true);
    assert.ok(edge().distanceTo(finish ? raised : rest) < 1e-6);
    reach.restore();
    reach.apply(0.02, 0, 0, 1.7, false);
    assert.ok(edge().distanceTo(rest) < 1e-6);
    blade.geometry.dispose();
    blade.material.dispose();
  }
});

void test('the overhead turn carries the waist through a sudden hip pivot and releases both joints on interruption', (): void => {
  for (const hz of [30, 60, 120]) {
    const { root, hips, spine, blade, reach } = fighter(0.89);
    const mixer = new AnimationMixer(root);
    const action = mixer.clipAction(new AnimationClip('Sword_Slam', 2, [])).play();
    reach.start(action, 0.2, 0.3, true);
    hips.rotation.y = 1;
    spine.rotation.x = -0.7;
    const authored = hips.quaternion.clone();
    const twist = spine.quaternion.clone();
    reach.apply(1 / hz, 0, 0, 1.7, true);
    const turned = hips.quaternion.clone();
    assert.ok(turned.angleTo(authored) > 0.5 && turned.angleTo(authored) < 1);
    assert.ok(spine.quaternion.angleTo(twist) > 0.2);
    reach.restore();
    assert.ok(hips.quaternion.equals(authored) && spine.quaternion.equals(twist));
    reach.apply(0, 0, 0, 1.7, true);
    assert.ok(hips.quaternion.angleTo(turned) < 1e-6);
    reach.restore();
    reach.start(mixer.clipAction(new AnimationClip('Cast', 1, [])).play(), 0.2, 0.3);
    reach.apply(1 / hz, 0, 0, 1.7, true);
    assert.ok(hips.quaternion.equals(authored) && spine.quaternion.equals(twist));
    blade.geometry.dispose();
    blade.material.dispose();
  }
});

function swing(hz: number, hidden: boolean, clip: string, range: number = 1.84, height: number = 0.89): Vector3 {
  const heave: boolean = clip === 'Sword_Slam';
  const { root, hips, spine, shoulder, elbow, hand, holder, blade, reach } = fighter(height);
  const action = new AnimationMixer(root).clipAction(new AnimationClip(clip, 1.56, [])).play();
  const before = new Quaternion();
  const previousGrip = new Quaternion();
  const tip = new Vector3();
  reach.start(action, 0.1, 0.16, heave);
  for (let i: number = 1; i <= hz / 10; i++) {
    const hit: boolean = i === hz / 10;
    const roll: boolean = clip === 'Sword_Combo_C' && hit && !hidden && hz === 60;
    hand.rotation.set(0, i === 1 ? 1.8 : 0, roll ? 1.54 : 0);
    const original = hand.quaternion.clone();
    reach.apply(1 / hz, 0, 0, range, true, !hidden || hit);
    if (roll) assert.ok(hand.getWorldQuaternion(new Quaternion()).angleTo(previousGrip) < 1);
    hand.getWorldQuaternion(previousGrip);
    if (heave) {
      assert.equal(reach.feet.weight, 0);
      assert.equal(reach.active(action), false);
      if (hit) assert.ok(hand.quaternion.equals(original));
    }
    if (i === 1 && !hidden) {
      const turn: number = hand.getWorldQuaternion(new Quaternion()).angleTo(before);
      assert.ok(turn > 0 && turn < 1.1);
    }
    if (hit) {
      if (clip === 'Sword_Combo_C' && range > 2) assert.ok(spine.rotation.x > 0);
      else if (!heave) assert.ok(spine.rotation.x < -0.3);
      if (height < 0.8) {
        const rise: number = hips.position.y - height;
        assert.ok(Math.abs(rise - 0.19) < 1e-6);
        const cancel: number = rise * (1 - reach.feet.weight);
        assert.ok(Math.abs(reach.feet.left.y + cancel) < 1e-6);
        assert.ok(Math.abs(reach.feet.right.y + cancel) < 1e-6);
      }
      holder.localToWorld(tip.set(0, 0, 1.16));
      if (heave) assert.ok(tip.distanceTo(new Vector3(-0.125, 1.23, 2.11)) < 1e-6);
    }
    reach.restore();
    assert.ok(spine.quaternion.equals(before));
    assert.ok(shoulder.quaternion.equals(before));
    assert.ok(elbow.quaternion.equals(before));
    assert.ok(hand.quaternion.equals(original));
  }
  if (height < 0.8) {
    assert.equal(hips.position.y, height);
    for (let i: number = 0; i < hz / 15; ++i) {
      reach.restore();
      reach.apply(1 / hz, 0, 0, range, true);
    }
    assert.ok(reach.feet.left.y - reach.feet.right.y > 0.09);
    assert.ok(Math.abs(reach.feet.right.y + (hips.position.y - height) * (1 - reach.feet.weight)) < 1e-6);
    reach.restore();
    assert.equal(hips.position.y, height);
  }
  if (!heave) {
    assert.ok(reach.active(action));
    const interrupt = action.getMixer().clipAction(new AnimationClip('Cast', 1, [])).play();
    reach.start(interrupt, 0.2, 0.3);
    assert.ok(action.enabled && !reach.active(action));
    assert.equal(reach.feet.weight, 0);
    reach.apply(1 / hz, 0, 0, range, true);
    assert.ok(spine.quaternion.equals(before));
  }
  blade.geometry.dispose();
  blade.material.dispose();
  return tip;
}

void test('the low reverse pose keeps the lead boot down and steps through on the trailing side', (): void => {
  for (const hz of [30, 60, 120]) swing(hz, false, 'Sword_Combo_B', 1.3, 0.58);
});

void test('the reverse cut and downswing skim close armour and extend at range without residual lag at contact', (): void => {
  for (const clip of ['Sword_Combo_B', 'Sword_Combo_C']) {
    const near = swing(60, true, clip);
    const far = swing(60, true, clip, 2.4);
    assert.ok(near.distanceTo(new Vector3(0.15, 1.2, 1.5)) < 0.07);
    assert.ok(far.z > 2.4 && Math.abs(far.x) < 0.05);
    for (const hz of [30, 60, 120]) for (const hidden of [false, true]) {
      assert.ok(swing(hz, hidden, clip).distanceTo(near) < 1e-6);
      assert.ok(swing(hz, hidden, clip, 2.4).distanceTo(far) < 1e-6);
    }
  }
  for (const hz of [30, 60, 120]) assert.ok(swing(hz, false, 'Sword_Slam').distanceTo(swing(hz, true, 'Sword_Slam')) < 1e-6);
});

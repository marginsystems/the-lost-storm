import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Group, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { soleHeight } from './stride-contact.ts';
import { swordStride } from './sword-stride.ts';

interface Boot {
  readonly ankle: Group;
  readonly toe: Group;
}

function leg(root: Group, side: 'l' | 'r', forward: number): Boot {
  const thigh = new Group();
  const calf = new Group();
  const ankle = new Group();
  const toe = new Group();
  thigh.name = 'thigh_' + side;
  calf.name = 'calf_' + side;
  ankle.name = 'foot_' + side;
  toe.name = 'ball_' + side;
  root.add(thigh);
  thigh.add(calf);
  calf.add(ankle);
  ankle.add(toe);
  thigh.position.set(side === 'l' ? 0.17 : -0.17, 0.901, forward - 0.16);
  calf.position.set(0, -0.4, 0.46);
  ankle.position.set(0, -0.4, -0.46);
  ankle.rotation.x = Math.PI / 2;
  toe.position.y = 0.16;
  return { ankle, toe };
}

function position(node: Group): Vector3 {
  return node.getWorldPosition(new Vector3());
}

function height(boot: Boot, root: Group): number {
  boot.toe.updateWorldMatrix(true, false);
  return (soleHeight(boot.ankle, boot.toe) - root.position.y) / root.scale.y;
}

for (const hz of [30, 60, 120]) {
  void test(`a fitted overhead swing at ${hz} Hz passes weight between the boots and restores at contact`, (): void => {
    const root = new Group();
    root.rotation.y = 1.83;
    root.position.set(-4, 1, 7);
    root.scale.setScalar(1.24);
    const left = leg(root, 'l', 0.42);
    const right = leg(root, 'r', -0.23);
    const stride = must(swordStride(root, root.scale.x), 'stride');
    const action = new AnimationMixer(root).clipAction(new AnimationClip('Sword_Slam', 1, []));
    const leftStart = position(left.toe);
    const rightStart = position(right.toe);
    stride.start(action, 0.4, true);
    for (let i: number = 1; i <= hz * 0.4; ++i) {
      const phase: number = i / (hz * 0.4);
      stride.restore();
      assert.ok(position(left.toe).distanceTo(leftStart) < 1e-6);
      assert.ok(position(right.toe).distanceTo(rightStart) < 1e-6);
      stride.track(action, 1 / hz);
      stride.apply(root.position.y, undefined, undefined);
      if (phase <= 0.44) assert.ok(position(left.toe).distanceTo(leftStart) < 1e-6);
      if (phase > 0.36 && phase < 0.45) assert.ok(height(right, root) > 0.15);
      if (phase > 0.67 && phase < 0.82) {
        assert.ok(height(left, root) > 0.1);
        assert.ok(height(right, root) < 0.018);
        const planted = position(right.toe);
        const lifted = position(left.toe);
        stride.restore();
        stride.track(action, 0);
        stride.apply(root.position.y, undefined, undefined);
        assert.ok(position(right.toe).distanceTo(planted) < 1e-6);
        assert.ok(position(left.toe).distanceTo(lifted) < 1e-6);
      }
      if (phase >= 1) {
        assert.ok(position(left.toe).distanceTo(leftStart) < 1e-6);
        assert.ok(position(right.toe).distanceTo(rightStart) < 1e-6);
      }
    }
  });
}

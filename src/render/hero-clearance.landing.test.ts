import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Bone, Group, Vector3, type Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { heroClearance } from './hero-clearance.ts';

const def = must(loadContent().rigs.get('hero_man'), 'warrior');

interface LandingLeg {
  readonly thigh: Bone;
  readonly shin: Bone;
  readonly foot: Bone;
  height: number;
}

function joint(parent: Object3D, name: string, y: number): Bone {
  const bone = new Bone();
  bone.name = name;
  bone.position.y = y;
  parent.add(bone);
  return bone;
}

void test('the diving heels descend through the back roll without popping straight before the brace', (): void => {
  for (const yaw of [-2.9, 0, 1.1]) {
    const root = new Group();
    root.rotation.y = yaw;
    const pelvis = joint(root, 'pelvis', 0);
    joint(pelvis, 'hand_r', 0.6);
    const legs = ['l', 'r'].map((side: string): LandingLeg => {
      const thigh = joint(pelvis, 'thigh_' + side, 0);
      thigh.position.x = side === 'l' ? 0.11 : -0.11;
      const shin = joint(thigh, 'calf_' + side, 0.51);
      const foot = joint(shin, 'foot_' + side, 0.55);
      joint(foot, 'ball_' + side, 0.14);
      return { thigh, shin, foot, height: 1 };
    });
    const clearance = must(heroClearance({ root, model: root, def }, 1), 'clearance');
    const roll = new AnimationMixer(root).clipAction(new AnimationClip('Roll', 1, [])).play();
    clearance.start(roll);
    for (const [phase, height, hip, knee] of [
      [0.414, 0.485, -1.34, 1.87],
      [0.442, 0.207, -0.8, 1.5],
      [0.47, 0.057, -0.48, 1.51],
      [0.5, 0.07, -0.41, 2.04],
      [0.531, 0.13, 0.35, 2.15],
    ] as const) {
      pelvis.position.y = height;
      roll.time = phase;
      for (const { thigh, shin } of legs) {
        thigh.rotation.x = hip;
        shin.rotation.x = knee;
      }
      clearance.apply(0, true);
      for (const leg of legs) {
        const at = leg.foot.getWorldPosition(new Vector3());
        const kneeAt = leg.shin.getWorldPosition(new Vector3());
        assert.ok(Math.abs(at.distanceTo(kneeAt) - 0.55) < 1e-6);
        assert.ok(Math.abs(kneeAt.distanceTo(leg.thigh.getWorldPosition(new Vector3())) - 0.51) < 1e-6);
        assert.ok(at.y < leg.height && at.y > leg.height - 0.28, `${phase} at ${yaw} from ${leg.height} to ${at.y}`);
        leg.height = at.y;
      }
      clearance.restore();
      assert.equal(pelvis.position.y, height);
      for (const { thigh, shin } of legs) {
        assert.ok(Math.abs(thigh.rotation.x - hip) < 1e-6);
        assert.ok(Math.abs(shin.rotation.x - knee) < 1e-6);
      }
    }
  }
});

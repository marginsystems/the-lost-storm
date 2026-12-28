import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, Group, Vector3, VectorKeyframeTrack, type Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { ACTOR, createActorView, type ActorPose, type ActorView, type SyncOptions } from './actor-view.ts';
import { instantiateRig, type CharacterLibrary, type LoadedRig } from './character-loader.ts';

const WINDUP: ActorPose = { pos: { x: 0, z: 0 }, motion: 'still', busy: true, facing: 0, gait: 0, knockTime: 0, deadTime: 0, beat: null, held: false };
const OPTIONS: SyncOptions = { seen: true, turnRate: ACTOR.turnRate, rise: 1, floor: 0, runningLean: false };
const content = loadContent();

function joint(parent: Object3D, name: string, x: number, y: number, z: number): Bone {
  const bone = new Bone();
  bone.name = name;
  bone.position.set(x, y, z);
  parent.add(bone);
  return bone;
}

function warrior(): ActorView {
  const def = must(content.rigs.get('hero_man'), 'warrior');
  const source = must(def.clips.actions['slam_millrace'], 'Millrace');
  const template = new Group();
  const tracks: VectorKeyframeTrack[] = [];
  const duration = 7 / 3;
  const impactTime = source.impactFraction * duration;
  for (const side of ['l', 'r']) {
    const x = side === 'l' ? 0.15 : -0.15;
    const thigh = joint(template, 'thigh_' + side, x, 0.8, 0);
    const knee = joint(thigh, 'calf_' + side, 0, -0.29, 0.45);
    const ankle = joint(knee, 'foot_' + side, 0, -0.29, -0.45);
    joint(ankle, 'ball_' + side, 0, -0.08, 0.125);
    tracks.push(new VectorKeyframeTrack(thigh.name + '.position', [0, impactTime], [x, 0.8, 0, x, 0.8, side === 'r' ? 0.35 : -0.35]));
  }
  const idle = new AnimationClip('idle', 1, []);
  const clip = new AnimationClip(source.clip, duration, tracks);
  const actions = new Map([['slam_millrace', { clip, impactTime }]]);
  const loaded: LoadedRig = {
    def, template, bodyParts: [], bodyMasks: new Map(), fitted: new Map(),
    clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions, unarmed: null, stances: new Map() },
  };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  const rig = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  return createActorView(rig, 1, 0, undefined, undefined, true);
}

void test('reduced motion keeps both Millrace boots on the authored track even when enabled mid-windup', (): void => {
  for (const hz of [30, 60, 120]) {
    for (const reducedAtStart of [false, true]) {
      const view = warrior();
      assert.ok(view.startAction('slam_millrace', 0.2, 0.3));
      for (let frame = 1; frame <= hz / 5; frame++) {
        const reduced = reducedAtStart || frame > hz / 10;
        view.sync(1 / hz, WINDUP, { ...OPTIONS, reducePhysiqueMotion: reduced });
        for (const side of ['l', 'r']) {
          const thigh = must(view.rig.model.getObjectByName('thigh_' + side), 'thigh');
          const ankle = must(view.rig.model.getObjectByName('foot_' + side), 'boot');
          const offset = thigh.getWorldPosition(new Vector3()).z - ankle.getWorldPosition(new Vector3()).z;
          if (reduced) assert.ok(Math.abs(offset) < 1e-6);
          if (frame === hz / 10 && !reduced) assert.ok(Math.abs(offset) > 0.01);
          if (frame === hz / 5) assert.ok(Math.abs(Math.abs(thigh.position.z) - 0.35) < 1e-6);
        }
      }
      view.dispose();
    }
  }
});

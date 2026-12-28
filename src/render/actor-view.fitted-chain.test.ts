import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BoxGeometry, Group, Mesh, Quaternion, QuaternionKeyframeTrack, Vector3, type Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { createActorView, type ActorPose, type ActorView, type SyncOptions } from './actor-view.ts';
import { strikeTiming } from './strike-arc.ts';
import { strikeClock } from './strike-pace.ts';
import { heldBlade } from './blade-sampler.ts';
import { instantiateRig, type ActionClip, type CharacterLibrary, type LoadedRig } from './character-loader.ts';

const content = loadContent();
const WINDUP: number = 0.16;
const GUARD = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1);
const POSE: ActorPose = { pos: { x: 0, z: 0 }, motion: 'still', busy: true, facing: 0, gait: 0, knockTime: 0, deadTime: 0, beat: null, held: false };
const OPTIONS: SyncOptions = { swordRange: 1.8, seen: true, turnRate: 22, rise: 1, floor: 0 };

function bone(parent: Object3D, name: string, x: number, y: number, z: number): Bone {
  const child = new Bone();
  child.name = name;
  child.position.set(x, y, z);
  parent.add(child);
  return child;
}

function warrior(swing: boolean = false): ActorView {
  const def = must(content.rigs.get('hero_man'), 'warrior');
  const template = new Group();
  const pelvis = bone(template, 'pelvis', 0, 0.9, 0);
  const spine = bone(pelvis, 'spine_01', 0, 0.3, 0);
  bone(spine, 'Head', 0, 0.47, 0);
  for (const side of ['l', 'r']) {
    const shoulder = bone(spine, 'upperarm_' + side, side === 'l' ? 0.23 : -0.23, 0.2, 0);
    const elbow = bone(shoulder, 'lowerarm_' + side, 0, -0.2, 0.23);
    bone(elbow, 'hand_' + side, 0, 0.05, 0.28);
  }
  const actions = new Map<string, ActionClip>();
  for (const key of ['attack', 'attack_b', 'attack_c', 'sweep']) {
    const source = must(def.clips.actions[key], key);
    const pose = key === 'attack' ? new Quaternion() : GUARD;
    const clip = new AnimationClip(source.clip, 1, [new QuaternionKeyframeTrack('hand_l.quaternion', [0], pose.toArray())]);
    if (swing) {
      const arc: number[] = [0, 0.18, 1.8, 2.2].flatMap((angle: number): number[] => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), angle).toArray());
      const hit: number = clip.duration * source.impactFraction;
      clip.tracks.push(new QuaternionKeyframeTrack('upperarm_r.quaternion', [0, hit / 2, hit, clip.duration], arc));
    }
    actions.set(key, { clip, impactTime: clip.duration * source.impactFraction });
  }
  const idle = new AnimationClip('idle', 1, []);
  const loaded: LoadedRig = {
    def, template, bodyParts: [], bodyMasks: new Map(), fitted: new Map(),
    clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions, unarmed: null, stances: new Map() },
  };
  const sword = must(content.attachments.get('stormglass_longsword'), 'sword');
  const steel = new Mesh(new BoxGeometry(0.04, 1.15, 0.08));
  steel.position.y = 0.575;
  const library: CharacterLibrary = {
    rigs: new Map([[def.id, loaded]]), wearables: new Map(),
    attachments: new Map([[sword.id, { def: sword, template: new Group().add(steel) }]]),
  };
  const rig = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  rig.setGear([sword.id]);
  assert.ok(heldBlade(rig));
  return createActorView(rig, 1, 0, undefined, undefined, true);
}

void test('an interrupt without a reaction clip preserves the fitted sword contact', (): void => {
  const options: SyncOptions = { ...OPTIONS, runningLean: false };
  const impact = (interrupt: boolean): Vector3 => {
    const view = warrior(true);
    const blade = must(heldBlade(view.rig), 'sword');
    assert.ok(view.startAction('attack', WINDUP, 0.2));
    view.sync(WINDUP / 2, POSE, options);
    if (interrupt) view.interrupt();
    view.sync(WINDUP / 2, POSE, options);
    const tip = blade.holder.localToWorld(blade.tip.clone());
    view.dispose();
    return tip;
  };
  assert.ok(impact(true).distanceTo(impact(false)) < 1e-6);
});

for (const key of ['attack_b', 'attack_c', 'sweep']) {
  const fitted: boolean = key !== 'sweep';
  void test(`${key} blends the guard through ${fitted ? 'the fitted strike fade' : 'ordinary pose carry'} and reaches the impact marker`, (): void => {
    const view = warrior();
    const hand = must(view.rig.model.getObjectByName('hand_l'), 'off hand');
    const next = must(view.rig.clips.actions.get(key), key);
    assert.ok(view.startAction('attack', WINDUP, 0.2));
    view.sync(WINDUP, POSE, OPTIONS);
    const prior = hand.quaternion.clone();
    assert.ok(view.startAction(key, WINDUP, 0.2));
    const incoming = must(view.rig.mixer.existingAction(next.clip), 'incoming strike');
    view.sync(WINDUP / 4, POSE, OPTIONS);
    const progress: number = hand.quaternion.angleTo(prior) / prior.angleTo(GUARD);
    assert.ok(progress > 0 && progress < 1);
    if (fitted) assert.ok(Math.abs(incoming.getEffectiveWeight() - progress) < 1e-5, 'the mixer alone must blend the fitted strike');
    else assert.equal(incoming.getEffectiveWeight(), 1);
    view.sync(3 * WINDUP / 4, POSE, OPTIONS);
    assert.ok(Math.abs(incoming.time - next.impactTime) < 1e-6);
    assert.ok(hand.quaternion.angleTo(GUARD) < 1e-3);
    view.dispose();
  });
}

for (const hz of [30, 60, 120]) {
  void test(`a fitted hasted combination reaches all three hits and holds the evolving guard between them at ${hz} Hz`, (): void => {
    const view = warrior(true);
    const wait = (seconds: number, busy: boolean): void => {
      for (let left: number = seconds; left > 1e-8; left -= 1 / hz) view.sync(Math.min(1 / hz, left), { ...POSE, busy }, OPTIONS);
    };
    for (const key of ['attack', 'attack_b', 'attack_c']) {
      const entry = must(view.rig.clips.actions.get(key), key);
      const windup: number = key === 'attack_c' ? 0.16 : 0.09;
      assert.ok(view.startAction(key, windup, 0.13));
      const action = must(view.rig.mixer.existingAction(entry.clip), 'strike');
      wait(windup, true);
      assert.ok(Math.abs(action.time - entry.impactTime) < 1e-5);
      wait(0.13, true);
      const ready: number = action.time;
      wait(0.1, false);
      if (key !== 'attack_c') {
        assert.equal(action.getEffectiveWeight(), 1);
        assert.ok(action.time > ready);
        if (key === 'attack_b') {
          const timing = strikeTiming(entry, windup, 0.13, 0.04, 0.1, key, true);
          const extra: number = must(timing.combo, 'reverse guard').guard;
          assert.ok(Math.abs(entry.impactTime + timing.follow * (0.13 + 0.04 + extra) - entry.clip.duration) < 1e-6);
        }
      }
      const clock = must(strikeClock(view.rig, entry, 0, false, true), 'approach');
      assert.equal(clock.tail, 0);
      assert.equal(clock.approach(1), entry.impactTime);
      assert.equal(clock.recover(1), entry.impactTime);
      const full = must(strikeClock(view.rig, entry, 0), 'full');
      assert.ok(full.tail > 0 && full.recover(1) > entry.impactTime);
      assert.equal(clock.approach(0.5), full.approach(0.5));
    }
    wait(0.4, false);
    const idle = must(view.rig.mixer.existingAction(view.rig.clips.idle), 'idle');
    assert.equal(idle.getEffectiveWeight(), 1);
    view.dispose();
  });
}

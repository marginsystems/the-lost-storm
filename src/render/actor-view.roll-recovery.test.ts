import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { createActorView, type ActorPose, type ActorView } from './actor-view.ts';
import { instantiateRig, type CharacterLibrary, type LoadedRig, type RigClipSet } from './character-loader.ts';

const def = must(loadContent().rigs.get('hero_man'), 'hero');
const idle = new AnimationClip('stand', 1, []);
const run = new AnimationClip('run', 1, []);
const attack = new AnimationClip('cut', 1, []);
const roll = new AnimationClip('Roll', 1, []);
const still: ActorPose = { pos: { x: 0, z: 0 }, motion: 'still', gait: 0, busy: false, facing: 0, knockTime: 0, deadTime: 0, held: false, beat: null };
const options = { turnRate: 22, floor: 0, rise: 1, seen: true, runningLean: true };

function rolling(hz: number): ActorView {
  const clips: RigClipSet = {
    idle, run, gaits: [{ clip: run, groundSpeed: 6 }], hit: [], death: [], rise: null, unarmed: null, stances: new Map(),
    actions: new Map([['evade', { clip: roll, impactTime: 0.55 }], ['attack', { clip: attack, impactTime: 0.2 }]]),
  };
  const loaded: LoadedRig = { def, template: new Group(), clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables: new Map() };
  const rig = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  const view = createActorView(rig, 1, 0, undefined, undefined, true);
  assert.ok(view.startAction('evade', 0.36, 0.12));
  for (let frame: number = 0; frame < 0.6 * hz; frame++) {
    const busy: boolean = frame / hz < 0.48;
    view.sync(1 / hz, { ...still, busy, motion: frame / hz < 0.36 ? 'dash' : 'still' }, { ...options, runningLean: !busy });
  }
  return view;
}

void test('an uninterrupted dive plays the full landing before blending to idle', (): void => {
  for (const hz of [30, 60, 120]) {
    const view = rolling(hz);
    const action = must(view.rig.mixer.existingAction(roll), 'dive');
    for (let frame: number = hz * 0.6; frame / hz < 1.2; frame++) {
      const time: number = frame / hz;
      if (time < 0.88) {
        assert.equal(action.getEffectiveWeight(), 1);
        assert.ok(Math.abs(action.time - (0.55 + (time - 0.36) * 0.45 / 0.52)) < 1e-6);
      } else assert.equal(action.time, roll.duration);
      view.sync(1 / hz, still, options);
    }
    assert.equal(action.getEffectiveWeight(), 0);
    view.dispose();
  }
});

void test('a stride or attack interrupts the landing on the first frame of renewed input', (): void => {
  for (const next of [attack, run]) {
    const view = rolling(60);
    if (next === attack) assert.ok(view.startAction('attack', 0.2, 0.3));
    view.sync(1 / 60, next === attack ? { ...still, busy: true } : { ...still, motion: 'stride', gait: 6, pos: { x: 0, z: 0.1 } }, options);
    assert.ok(must(view.rig.mixer.existingAction(next), 'input').getEffectiveWeight() > 0);
    assert.ok(must(view.rig.mixer.existingAction(roll), 'dive').getEffectiveWeight() < 1);
    view.dispose();
  }
});

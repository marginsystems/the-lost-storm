import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type AnimationAction, AnimationClip, AnimationMixer, Group } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { HERO } from '../../sim/hero.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-view.ts';
import { createActorView } from './actor-view.ts';
import type { ActionClip, CharacterLibrary, LoadedRig, RigClipSet } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { SPIN_STYLES } from './spin-style.ts';
import { spinWeight } from './spin-clips.ts';

const content: Content = loadContent();

void test('an attack sharing a fallback spin pose keeps its own timing on takeover', (): void => {
  const def: RigDef = must(content.rigs.get(content.player.heroes[1]?.rig ?? ''), 'hero rig');
  const swing: AnimationClip = new AnimationClip('combat_attack_02', 1.25, []);
  const entry: ActionClip = { clip: swing, impactTime: 0.375 };
  const view: ActorView = heroView(def, new Map([['sweep', entry]]));
  const pose = { animation: 'sweep', turn: 1, lean: 0, leanAt: 0, cycle: null, clips: SPIN_STYLES.whirlwind_upright.clips };
  view.spin(pose);
  const action = must(view.rig.mixer.existingAction(swing), 'swing');
  assert.equal(action.timeScale, 0);
  view.spin({ ...pose, turn: Math.PI * 2 });
  assert.equal(action.time, entry.impactTime);
  assert.ok(view.startAction('sweep', 0.25, 0.3));
  view.spin({ ...pose, animation: null, turn: 0 });
  assert.equal(action.timeScale, 1.5);
  assert.equal(action.time, 0);
  view.dispose();
});

function heroView(def: RigDef, actions: ReadonlyMap<string, ActionClip>, hit: readonly AnimationClip[] = []): ActorView {
  const clips: RigClipSet = { idle: new AnimationClip('idle', 1, []), run: new AnimationClip('run', 1, []), gaits: [], hit, death: [], rise: null, actions: new Map(actions), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template: new Group(), clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables: new Map() };
  return createActorView(instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), HERO.size, 0);
}

void test('an interrupt keeps the hit reaction when the authored spin ends on the same frame', (): void => {
  const def: RigDef = must(content.rigs.get(content.player.heroes[0]?.rig ?? ''), 'hero rig');
  const hit = new AnimationClip('hit', 0.3, []);
  const ending = new AnimationClip('release', 0.5, []);
  const view = heroView(def, new Map([
    ['spin_upright_in', { clip: new AnimationClip('gather', 0.3, []), impactTime: 0 }],
    ['spin_upright_loop', { clip: new AnimationClip('turn', 1, []), impactTime: 0 }],
    ['spin_upright_out', { clip: ending, impactTime: 0 }],
  ]), [hit]);
  const pose = { animation: 'sweep', turn: 1, lean: 0, leanAt: 0, cycle: null, clips: SPIN_STYLES.whirlwind_upright.clips };
  view.spin(pose);
  view.interrupt();
  view.spin({ ...pose, animation: null, turn: 0 });
  assert.equal(view.rig.mixer.existingAction(hit)?.isRunning(), true);
  assert.equal(view.rig.mixer.existingAction(ending), null);
  view.dispose();
});

void test('the long windup blends through the change of blade direction while the matched Mage poses connect quickly', (): void => {
  const actor: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: true, held: false, beat: null, deadTime: 0 };
  const options: SyncOptions = { rise: 1, floor: 0, turnRate: 22, seen: true };
  const pose = { animation: 'sweep', turn: 1, lean: 0, leanAt: 0, cycle: null, clips: SPIN_STYLES.whirlwind_upright.clips };
  for (const hz of [30, 60, 120, 144]) {
    for (const [index, duration] of [0.6, 0.31].entries()) {
      const def = must(content.rigs.get(content.player.heroes[index]?.rig ?? ''), 'hero');
      const opening = new AnimationClip('gather', duration, []);
      const loop = new AnimationClip('loop', 0.5, []);
      const ending = new AnimationClip('release', index === 0 ? 0.8 : 0.46, []);
      const view = heroView(def, new Map([
        ['spin_upright_in', { clip: opening, impactTime: 0 }],
        ['spin_upright_loop', { clip: loop, impactTime: 0 }],
        ['spin_upright_out', { clip: ending, impactTime: 0 }],
      ]));
      const advance = (seconds: number, spinning: boolean): void => {
        for (let frame: number = 0; frame < Math.ceil(hz * seconds); frame += 1) {
          view.spin(spinning ? pose : { ...pose, animation: null, turn: 0 });
          view.sync(1 / hz, actor, options);
        }
      };
      advance(0.46, true);
      const running = must(view.rig.mixer.existingAction(loop), 'turning');
      const weight: number = running.getEffectiveWeight();
      assert.ok(index === 0 ? weight > 0.25 && weight < 0.8 : weight === 1, `${hz} Hz, ${weight}`);
      advance(0.22, true);
      assert.equal(running.getEffectiveWeight(), 1);
      advance(0.16, false);
      const release: number = must(view.rig.mixer.existingAction(ending), 'release').getEffectiveWeight();
      assert.ok(index === 0 ? release > 0.4 && release < 0.85 : release === 1, `${hz} Hz, ${release}`);
      view.dispose();
    }
  }
});

void test('the pivot keeps its full weight across spin blends then fades with the release', (): void => {
  const mixer = new AnimationMixer(new Group());
  const layers: Set<AnimationAction> = new Set();
  const opening = mixer.clipAction(new AnimationClip('opening', 1, []));
  const loop = mixer.clipAction(new AnimationClip('loop', 1, []));
  const ending = mixer.clipAction(new AnimationClip('ending', 1, []));
  assert.equal(spinWeight(layers, opening.setEffectiveWeight(1)), 1);
  assert.equal(spinWeight(layers, loop.setEffectiveWeight(0)), 1);
  opening.setEffectiveWeight(0.25);
  loop.setEffectiveWeight(0.75);
  assert.equal(spinWeight(layers, ending.setEffectiveWeight(0)), 1);
  opening.enabled = loop.enabled = false;
  assert.equal(spinWeight(layers, ending.setEffectiveWeight(0.4)), 0.4);
  ending.enabled = false;
  assert.equal(spinWeight(layers, ending), 0);
  assert.equal(layers.size, 0);
});

void test('a spin style whose clips the rig lacks plays the authored attack pose, and one whose clips it has plays them', (): void => {
  const def: RigDef = must(content.rigs.get(content.player.heroes[0]?.rig ?? ''), 'hero rig');
  const swing: AnimationClip = new AnimationClip('Sword_Attack', 1, []);
  const opening: AnimationClip = new AnimationClip('Whirlwind_In', 1, []);
  const pose = { animation: 'spin', turn: 0, lean: 0, leanAt: 0, cycle: null, clips: SPIN_STYLES.whirlwind.clips };
  const bare: ActorView = heroView(def, new Map([['spin', { clip: swing, impactTime: 0.4 }]]));
  bare.spin(pose);
  assert.equal(bare.rig.mixer.existingAction(swing)?.timeScale, 0);
  const whole: ActorView = heroView(def, new Map([['spin', { clip: swing, impactTime: 0.4 }], ['spin_whirlwind_in', { clip: opening, impactTime: 0 }], ['spin_whirlwind_loop', { clip: new AnimationClip('Whirlwind_Loop', 1, []), impactTime: 0 }], ['spin_whirlwind_out', { clip: new AnimationClip('Whirlwind_Out', 1, []), impactTime: 0 }]]));
  whole.spin(pose);
  assert.equal(whole.rig.mixer.existingAction(swing), null);
  assert.equal(whole.rig.mixer.existingAction(opening)?.isRunning(), true);
});

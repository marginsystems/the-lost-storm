import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BoxGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, QuaternionKeyframeTrack, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { RigDef } from '../../sim/content/types.ts';
import { angleBetween } from '../../sim/world/movement.ts';
import { createActorView, type ActorPose, type ActorView, type SyncOptions } from './actor-view.ts';
import { heldBlade, type Blade } from './blade-sampler.ts';
import { instantiateRig, type ActionClip, type CharacterLibrary, type LoadedRig } from './character-loader.ts';
import { createSpinPace } from './spin-pace.ts';
import { spinStyleFrom } from './spin-style.ts';

const content = loadContent();
const style = spinStyleFrom('');
const STILL: ActorPose = { pos: { x: 0, z: 0 }, motion: 'still', facing: 0, busy: false, held: false, beat: null, gait: 0, knockTime: 0, deadTime: 0 };
const OPTIONS: SyncOptions = { rise: 1, floor: 0, seen: true, turnRate: 22, runningLean: false };
const RATES: readonly number[] = [30, 60, 120, 144];
const UP = new Vector3(0, 1, 0);
const IMPACT: number = 0.4;

function clip(name: string, times: number[], bearings: number[]): AnimationClip {
  const rotations: number[] = bearings.flatMap((yaw: number): number[] => new Quaternion().setFromAxisAngle(UP, yaw).toArray());
  return new AnimationClip(name, -1, [new QuaternionKeyframeTrack('forearm.quaternion', times, rotations)]);
}

function armed(def: RigDef): ActorView {
  const arm = new Bone();
  arm.name = 'forearm';
  const hand = new Bone();
  hand.name = must(def.sockets['hand_r'], 'socket').bone;
  hand.position.set(0, 1.2, 0.5);
  const template: Group = new Group().add(arm.add(hand));
  const actions: Map<string, ActionClip> = new Map([
    ['spin_upright_in', { clip: clip('entry', [0, 0.31], [0, 1.35]), impactTime: 0 }],
    ['spin_upright_loop', { clip: clip('loop', [0, 0.5], [1.35, 1.35]), impactTime: 0 }],
    ['spin_upright_out', { clip: clip('plant', [0, 0.12, 0.46], [1.35, -0.05, 0]), impactTime: 0 }],
    ['sweep', { clip: clip('sweep', [0, 0.5], [-1, 1]), impactTime: IMPACT }],
    ['attack', { clip: clip('attack', [0, 0.34, IMPACT, 0.7], [0, 0, 2, 1]), impactTime: IMPACT }],
    ['cast', { clip: clip('cast', [0, IMPACT, 0.7], [-2, -1, 1]), impactTime: IMPACT }],
    ['roll', { clip: clip('roll', [0, IMPACT, 0.7], [-2, 1, 0]), impactTime: IMPACT }],
  ]);
  const idle: AnimationClip = clip('rest', [0, 1], [0, 0]);
  const run: AnimationClip = clip('stride', [0, 1], [-0.3, -0.3]);
  const loaded: LoadedRig = {
    def, template, bodyParts: [], bodyMasks: new Map(), fitted: new Map(),
    clips: { idle, run, gaits: [{ clip: run, groundSpeed: 5 }], hit: [], death: [], rise: null, actions, unarmed: null, stances: new Map() },
  };
  const steel = new Mesh(new BoxGeometry(0.12, 1, 0.04), new MeshStandardMaterial());
  steel.position.y = 0.5;
  const library: CharacterLibrary = {
    rigs: new Map([[def.id, loaded]]), wearables: new Map(),
    attachments: new Map([['millwheel', { def: must(content.attachments.get('millwheel'), 'blade'), template: new Group().add(steel) }]]),
  };
  const rig = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  rig.setGear(['millwheel']);
  const view = createActorView(rig, 1, 0, undefined, undefined, true);
  view.sync(0, STILL, OPTIONS);
  return view;
}

function angle(blade: Blade, origin?: Vector3): number {
  const tip: Vector3 = blade.holder.localToWorld(blade.tip.clone());
  if (origin !== undefined) tip.sub(origin);
  return Math.atan2(tip.x, tip.z);
}

function rollIntoSpin(fps: number, windup: number, sweep: string, tap: boolean): number[] {
  const hero = must(content.player.heroes[0], 'hero');
  const def = must(content.rigs.get(hero.rig), 'rig');
  const view = armed({ ...def, bodyParts: { ...def.bodyParts, arms: ['forearm'] } });
  const blade = must(heldBlade(view.rig), 'blade');
  const action = must(view.rig.clips.actions.get('sweep'), 'sweep');
  action.clip.name = sweep;
  const busy: ActorPose = { ...STILL, busy: true };
  assert.ok(view.startAction('roll', 0.2, 0.2));
  view.sync(0.2, busy, OPTIONS);
  const path: number[] = [angle(blade)];
  assert.ok(view.startAction('sweep', windup, 0.16));
  const hit: number = Math.ceil(windup * fps);
  for (let i: number = 0; i <= hit + fps; i++) {
    const released: boolean = i >= (tap ? hit : hit + Math.ceil(fps / 3));
    view.spin({ animation: released ? null : 'sweep', turn: i / fps, bearing: 0, lean: 0, leanAt: 0, cycle: null, clips: style.clips });
    view.sync(i === 0 ? 0 : 1 / fps, released ? STILL : busy, OPTIONS);
    path.push(angle(blade));
    if (i === 1) {
      view.sync(0, busy, OPTIONS);
      assert.ok(Math.abs(angleBetween(must(path.at(-1), 'blade'), angle(blade))) < 1e-6);
    }
  }
  assert.equal(view.rig.mixer.existingAction(action.clip)?.isScheduled(), false);
  view.dispose();
  return path;
}

function firstTurn(path: readonly number[]): number {
  return Math.abs(angleBetween(must(path[1], 'handoff'), must(path[2], 'first step')));
}

void test('a hasted sweep eases out of the roll without changing the spin impact, release or ordinary tempo', (): void => {
  for (const fps of [24, 30, 60, 120]) {
    for (const tap of [true, false]) {
      for (const windup of [0.09, 0.18]) {
        const baseline: number[] = rollIntoSpin(fps, windup, 'sweep', tap);
        const sword: number[] = rollIntoSpin(fps, windup, 'Sword_Sweep', tap);
        assert.ok(Math.abs(angleBetween(must(sword[0], 'roll'), must(sword[1], 'handoff'))) < 1e-6);
        if (windup === 0.18) assert.deepEqual(sword, baseline);
        else {
          assert.ok(firstTurn(sword) > 0 && firstTurn(sword) < firstTurn(baseline), String(fps));
          const hit: number = Math.ceil(windup * fps) + 1;
          assert.deepEqual(sword.slice(hit), baseline.slice(hit));
        }
      }
    }
  }
});

for (const hero of content.player.heroes) {
  const def: RigDef = must(content.rigs.get(hero.rig), 'hero');
  void test(`${hero.id} carries the actual blade forwards when released during the gather, loop blend or held turn, even into a stride`, (): void => {
    for (const fps of RATES) {
      const dt: number = 1 / fps;
      for (const held of [dt, 0.18, 0.3, 0.8]) {
        for (const walking of [true, false]) {
          const view = armed(def);
          const blade: Blade = must(heldBlade(view.rig), 'blade');
          const pace = createSpinPace(style);
          assert.ok(view.startAction('sweep', 0.18, 0.16));
          for (let i: number = 0; i < Math.round(held * fps); i++) {
            const turn: number = pace.step(dt, 0, Math.PI * 2 / 0.32, 0);
            view.spin({ animation: 'sweep', turn, bearing: 0, lean: 0, leanAt: turn, cycle: null, clips: style.clips });
            view.sync(dt, { ...STILL, busy: true }, OPTIONS);
          }
          const after: ActorPose = walking ? { ...STILL, motion: 'stride', gait: 5 } : STILL;
          let yaw: number = view.rig.root.rotation.y;
          let tip: number = angle(blade, view.rig.root.position);
          for (let i: number = 0; i <= fps * 1.15; i++) {
            view.spin({ animation: null, turn: 0, lean: 0, leanAt: 0, cycle: null, clips: style.clips });
            view.sync(i === 0 ? 0 : dt, { ...after, pos: { x: 0, z: after.gait * i * dt } }, OPTIONS);
            const turn: number = angleBetween(yaw, view.rig.root.rotation.y);
            const sweep: number = angleBetween(tip, angle(blade, view.rig.root.position));
            assert.ok(turn >= -1e-6 && sweep >= -1e-6, `${fps} Hz, ${held} s, ${i} ${after.motion} ${turn} ${sweep}`);
            if (i === 0) assert.ok(Math.abs(turn) + Math.abs(sweep) < 1e-6);
            yaw = view.rig.root.rotation.y;
            tip = angle(blade, view.rig.root.position);
          }
          assert.ok(Math.abs(angleBetween(yaw, after.facing)) < 1e-6);
          view.dispose();
        }
      }
    }
  });

  void test(`${hero.id} connects different skills through a second interruption and still hits the marker on time`, (): void => {
    for (const fps of RATES) {
      const view = armed(def);
      const blade = must(heldBlade(view.rig), 'blade');
      const busy: ActorPose = { ...STILL, busy: true };
      const windup: number = 0.16;
      const dt: number = 1 / fps;
      assert.ok(view.startAction('attack', windup, 0.22));
      view.sync(windup, busy, OPTIONS);
      for (const name of ['cast', 'attack']) {
        const prior: number = angle(blade);
        assert.ok(view.startAction(name, windup, 0.22));
        view.sync(0, busy, OPTIONS);
        assert.ok(Math.abs(angleBetween(prior, angle(blade))) < 1e-6);
        view.sync(dt, busy, OPTIONS);
      }
      const strike = must(view.rig.clips.actions.get('attack'), 'strike');
      const action = must(view.rig.mixer.existingAction(strike.clip), 'action');
      view.sync(windup / 2 - dt, busy, OPTIONS);
      assert.ok(action.time > 0.34 && action.time < IMPACT);
      view.sync(windup / 2, busy, OPTIONS);
      assert.ok(Math.abs(action.time - IMPACT) < 1e-6);
      assert.equal(action.getEffectiveWeight(), 1);
      view.dispose();
    }
  });

  void test(`${hero.id} shortens only linked strike anticipation and keeps the contact frame and recovery`, (): void => {
    const busy: ActorPose = { ...STILL, busy: true };
    const windup: number = 0.14;
    for (const fps of RATES) {
      const view = armed(def);
      const blade = must(heldBlade(view.rig), 'blade');
      const strike = must(view.rig.clips.actions.get('attack'), 'strike');
      assert.ok(view.startAction('attack', windup, 0.2));
      const action = must(view.rig.mixer.existingAction(strike.clip), 'playing');
      assert.ok(Math.abs(action.time) < 1e-6);
      view.sync(windup / 4, busy, OPTIONS);
      const fresh: number = action.time;
      view.sync(3 * windup / 4, busy, OPTIONS);
      const impact: number = angle(blade);
      assert.ok(view.startAction('cast', 0.16, 0.2));
      view.sync(0.16, busy, OPTIONS);
      const prior: number = angle(blade);
      assert.ok(view.startAction('attack', windup, 0.2));
      view.sync(0, busy, OPTIONS);
      assert.ok(Math.abs(angleBetween(prior, angle(blade))) < 1e-6);
      assert.ok(Math.abs(action.time) < 1e-6);
      let elapsed: number = windup / 4;
      view.sync(elapsed, busy, OPTIONS);
      assert.ok(action.time > fresh && action.time < IMPACT);
      while (elapsed < windup) {
        const next: number = Math.min(windup, elapsed + 1 / fps);
        view.sync(next - elapsed, busy, OPTIONS);
        if (next < windup) assert.ok(action.time < IMPACT);
        elapsed = next;
      }
      assert.ok(Math.abs(action.time - IMPACT) < 1e-6);
      assert.ok(Math.abs(angleBetween(impact, angle(blade))) < 1e-6);
      view.sync(1 / fps, busy, OPTIONS);
      assert.ok(action.time > IMPACT);
      view.dispose();
    }
  });

  void test(`${hero.id} steers into a new running heading during the coast and eases in late changes`, (): void => {
    for (const fps of RATES) {
      const dt: number = 1 / fps;
      for (const steer of [0.12, 0.74]) {
        const view = armed(def);
        const blade: Blade = must(heldBlade(view.rig), 'blade');
        const pace = createSpinPace(style);
        assert.ok(view.startAction('sweep', 0.18, 0.16));
        for (let i: number = 0; i < Math.round(0.18 * fps); i++) {
          const turn: number = pace.step(dt, 0, Math.PI * 2 / 0.32, 0);
          view.spin({ animation: 'sweep', turn, bearing: 0, lean: 0, leanAt: turn, cycle: null, clips: style.clips });
          view.sync(dt, { ...STILL, busy: true }, OPTIONS);
        }
        let yaw: number = view.rig.root.rotation.y;
        let tip: number = angle(blade, view.rig.root.position);
        let x: number = 0;
        let z: number = 0;
        for (let i: number = 1; i <= fps * 1.4; i++) {
          const t: number = i * dt;
          const facing: number = t > steer ? -1.2 : 0;
          x += 5 * Math.sin(facing) * dt;
          z += 5 * Math.cos(facing) * dt;
          view.spin({ animation: null, turn: 0, lean: 0, leanAt: 0, cycle: null, clips: style.clips });
          view.sync(dt, { ...STILL, motion: 'stride', pos: { x, z }, gait: 5, facing }, { ...OPTIONS, runningLean: true });
          const step: number = angleBetween(yaw, view.rig.root.rotation.y);
          const next: number = angle(blade, view.rig.root.position);
          if (t <= 0.72) {
            assert.ok(step >= -1e-6);
            assert.ok(angleBetween(tip, next) >= -1e-6);
          }
          if (t > 0.76) assert.ok(Math.abs(step) < 12 * dt);
          if (steer < 0.2 && t > 0.76) assert.ok(Math.abs(angleBetween(view.rig.root.rotation.y, facing)) < 0.1);
          yaw = view.rig.root.rotation.y;
          tip = next;
        }
        assert.ok(Math.abs(angleBetween(yaw, -1.2)) < 1e-6);
        view.dispose();
      }
    }
  });

  void test(`${hero.id} cuts a gathering Millwheel directly into a dodge or strike without a neutral frame`, (): void => {
    for (const [name, windup] of [['roll', 0.36], ['attack', 0.14]] as const) {
      const view = armed(def);
      const blade = must(heldBlade(view.rig), 'blade');
      const pace = createSpinPace(style);
      assert.ok(view.startAction('sweep', 0.18, 0.16));
      for (let i: number = 0; i < 5; i++) {
        const turn: number = pace.step(1 / 60, 0, Math.PI * 2 / 0.32, 0);
        view.spin({ animation: 'sweep', turn, bearing: 0, lean: 0, leanAt: turn, cycle: null, clips: style.clips });
        view.sync(1 / 60, { ...STILL, busy: true }, OPTIONS);
      }
      const bearing: number = angle(blade);
      const yaw: number = view.rig.root.rotation.y;
      assert.ok(view.startAction(name, windup, 0.2));
      const pose: ActorPose = { ...STILL, motion: name === 'roll' ? 'dash' : 'still', busy: true, facing: -0.4 };
      view.spin({ animation: null, turn: 0, lean: 0, leanAt: 0, cycle: null, clips: style.clips });
      view.sync(0, pose, OPTIONS);
      assert.ok(Math.abs(angleBetween(bearing, angle(blade))) < 1e-6);
      view.sync(1 / 60, pose, OPTIONS);
      assert.ok(angleBetween(yaw, view.rig.root.rotation.y) > 0);
      view.sync(windup - 1 / 60, pose, OPTIONS);
      assert.ok(Math.abs(angleBetween(view.rig.root.rotation.y, pose.facing)) < 1e-6);
      const incoming = must(view.rig.clips.actions.get(name), 'incoming');
      const action = must(view.rig.mixer.existingAction(incoming.clip), 'playing');
      assert.ok(Math.abs(action.time - IMPACT) < 1e-6);
      view.dispose();
    }
  });
}

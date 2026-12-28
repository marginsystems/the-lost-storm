import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BoxGeometry, Color, Group, Line3, Mesh, Scene, Vector3, type Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigDef, SkillDef } from '../../sim/content/types.ts';
import type { WorldEvent } from '../../sim/world/types.ts';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { createActorView, type ActorPose } from './actor-view.ts';
import { bladePressure } from './blade-pressure.ts';
import { heldBlade } from './blade-sampler.ts';
import { instantiateRig, type CharacterLibrary, type LoadedRig, type RigInstance } from './character-loader.ts';
import { createTransients } from './effects-transients.ts';
import { heroClearance } from './hero-clearance.ts';
import { rollThreat } from './roll-turn.ts';
import { swordRange } from './sword-reach.ts';

const content = loadContent();
const skill: SkillDef = must(content.skills.get('cleave'), 'arc');

function bone(parent: Object3D, name: string, x: number, y: number, z: number): Bone {
  const child: Bone = new Bone();
  child.name = name;
  child.position.set(x, y, z);
  parent.add(child);
  return child;
}

function duelist(clip: AnimationClip, key: string = 'attack', impactTime: number = 0.252): RigInstance {
  const def: RigDef = {
    ...must(content.rigs.get('hero_man'), 'warrior'),
    scale: 1,
    sockets: { hand_r: { bone: 'hand_r', position: [0, 0, 0], rotationDegrees: [0, 0, 0], scale: 1 } },
  };
  const template = new Group();
  const hips = bone(template, 'pelvis', 0, 0.89, 0);
  const spine = bone(hips, 'spine_01', 0, 0.1, 0);
  const shoulder = bone(spine, 'upperarm_r', -0.23, 0.27, 0.42);
  const elbow = bone(shoulder, 'lowerarm_r', 0.015, -0.19, 0.26);
  bone(elbow, 'hand_r', 0.09, 0.16, 0.27);
  const idle = new AnimationClip('idle', 1, []);
  const loaded: LoadedRig = { def, template, clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map([[key, { clip, impactTime }]]), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const sword = new Group();
  const steel = new Mesh(new BoxGeometry(0.035, 0.09, 1.15));
  steel.position.z = 1.15 / 2;
  sword.add(steel);
  const attachment = must(content.attachments.get('stormglass_longsword'), 'sword');
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map([[attachment.id, { def: attachment, template: sword }]]), wearables: new Map() };
  const rig = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  rig.setGear([attachment.id]);
  return rig;
}

void test('the boss sweep follows the arc clock through hit stop and keeps travelling after impact', (): void => {
  const wind: number = 1.2;
  const pose: ActorPose = { pos: { x: 0, z: 0 }, motion: 'still', busy: true, facing: 0, gait: 0, knockTime: 0, deadTime: 0, beat: null, held: false };
  const sweep = must(content.rigs.get('timekeeper_figure')?.clips.actions['sweep'], 'sweep');
  for (const hz of [30, 60, 120]) {
    const clip = new AnimationClip(sweep.clip, 1.8, []);
    const impact: number = sweep.impactFraction * clip.duration;
    const rig = duelist(clip, 'sweep', impact);
    const view = createActorView(rig, 1.38, 0, undefined, undefined, false, 0, undefined, true);
    const options = { wallDt: 1 / hz, seen: true, monsterTurn: true, turnRate: 22, rise: 1, floor: 0 };
    assert.ok(view.startAction('sweep', wind, 0.6, true));
    const action = must(rig.mixer.existingAction(clip), 'sweep action');
    for (let i: number = 0; i <= hz * wind; i++) {
      const before: number = action.time;
      const arcLeft: number = Math.max(0, wind - i / hz);
      view.sync((i % 5 === 0 ? 0.05 : 1) / hz, { ...pose, arcLeft }, options);
      if (i > 0) assert.ok(action.time > before);
      if (arcLeft > 0) assert.ok(action.time < impact);
    }
    assert.ok(Math.abs(action.time - impact) < 1e-6);
    view.sync(1 / hz, { ...pose, arcLeft: 0 }, options);
    assert.ok(action.time > impact);
    view.dispose();
  }
});

void test('a fast cut reaches the same socket on the damage tick at close and extended range, even in hit stop', (): void => {
  const heading: number = -0.794;
  const front = new Vector3(Math.sin(heading), 0, Math.cos(heading));
  const origin = new Vector3(11, 2.35, 16);
  for (const hz of [30, 60, 120]) for (const gap of [1.21, 1.7, 1.837, 2, 2.793]) {
    const clip = new AnimationClip('Sword_Combo_A', 1.4, []);
    const rig = duelist(clip);
    const blade = must(heldBlade(rig), 'held sword');
    const seat = blade.holder.position.clone();
    const hand = must(blade.holder.parent, 'hand');
    const grip = hand.position.clone();
    const hips = must(rig.model.getObjectByName('pelvis'), 'pelvis');
    const base = hips.position.clone();
    const view = createActorView(rig, 1, heading, undefined, undefined, true);
    const wind: number = 0.0894;
    const pose: ActorPose = { pos: origin, motion: 'still', busy: true, facing: heading, gait: 0, knockTime: 0, deadTime: 0, beat: null, held: false };
    const options = { swordRange: gap, runningLean: false, seen: true, turnRate: 22, rise: 1, floor: origin.y };
    assert.ok(view.startAction('attack', wind, 0.155));
    const action = must(rig.mixer.existingAction(clip), 'swing');
    for (let i: number = 1; i <= Math.ceil(hz * wind); ++i) {
      const arcLeft: number = Math.max(0, wind - i / hz);
      view.sync((arcLeft > 0 ? 1 : 0.05) / hz, { ...pose, arcLeft }, options);
      if (arcLeft > 0) assert.ok(action.time < 0.252);
      assert.ok(blade.holder.position.equals(seat));
      assert.ok(hand.position.equals(grip));
      assert.ok(rig.root.position.equals(origin));
    }
    assert.ok(Math.abs(action.time - 0.252) < 1e-6);
    const target = origin.clone().addScaledVector(front, gap).add(new Vector3(0, 1.15, 0));
    const segment = new Line3(blade.holder.localToWorld(blade.hilt.clone()), blade.holder.localToWorld(blade.tip.clone()));
    const distance: number = segment.closestPointToPoint(target, true, new Vector3()).distanceTo(target);
    assert.ok(distance < 0.25, `${gap}m at ${hz}Hz missed by ${distance}`);
    const side: number = hand.getWorldPosition(new Vector3()).sub(origin).dot(new Vector3(front.z, 0, -front.x));
    if (gap < 1.9) assert.ok(side < -0.42);
    if (gap > 2.7) assert.ok(Math.abs(side) < 0.08);
    const pull: number = hips.position.distanceTo(base);
    if (gap > 2.7) assert.ok(pull > 0.49 && pull < 0.57);
    if (gap < 1.3) assert.ok(pull < 0.001);
    view.standDown();
    assert.ok(hips.position.equals(base));
    view.dispose();
  }
});

void test('Held Moment stops a winding cleave short of contact until the damage tick', (): void => {
  const hold: number = must(content.skills.get('keeper_bind'), 'Held Moment').hold;
  for (const hz of [30, 60, 120]) {
    const clip = new AnimationClip('Sword_Combo_A', 1.4, []);
    const rig = duelist(clip);
    const blade = must(heldBlade(rig), 'sword');
    const view = createActorView(rig, 1, 0, undefined, undefined, true);
    const pose: ActorPose = { pos: { x: 0, z: 0 }, motion: 'still', busy: true, facing: 1.1, gait: 0, knockTime: 0, deadTime: 0, beat: null, held: false };
    const options = { swordRange: 2.8, runningLean: false, seen: true, turnRate: 22, rise: 1, floor: 0 };
    assert.ok(view.startAction('attack', 0.14, 0.2));
    const action = must(rig.mixer.existingAction(clip), 'swing');
    const left: number = 0.02;
    view.sync(0.14 - left, { ...pose, arcLeft: left }, options);
    const time: number = action.time;
    const tip: Vector3 = blade.holder.localToWorld(blade.tip.clone());
    assert.ok(time > 0 && time < 0.252);
    for (let i: number = 0; i < hold * hz; ++i) {
      view.sync(1 / hz, { ...pose, arcLeft: left, held: true, tempo: 0 }, options);
      assert.ok(Math.abs(action.time - time) < 1e-6);
      assert.ok(blade.holder.localToWorld(blade.tip.clone()).distanceTo(tip) < 1e-6);
    }
    view.sync(left / 2, { ...pose, arcLeft: left / 2 }, options);
    assert.ok(action.time > time && action.time < 0.252);
    view.sync(left / 2, { ...pose, arcLeft: 0 }, options);
    assert.ok(Math.abs(action.time - 0.252) < 1e-6);
    assert.ok(Math.abs(rig.root.rotation.y - pose.facing) < 1e-6);
    view.dispose();
  }
});

void test('Held Moment keeps the landing brace and sword clearance through release', (): void => {
  const clip = new AnimationClip('Roll', 1, []);
  const rig = duelist(clip, 'roll', 0.55);
  const hips = must(rig.model.getObjectByName('pelvis'), 'pelvis');
  bone(hips, 'ball_l', 0.13, -0.91, 0);
  bone(hips, 'ball_r', -0.13, -0.91, 0);
  must(rig.model.getObjectByName('hand_r'), 'hand').rotation.x = 1.55;
  const sword = must(heldBlade(rig), 'sword');
  const view = createActorView(rig, 1, 0, undefined, undefined, true);
  const pose: ActorPose = { pos: { x: 0, z: 0 }, motion: 'still', busy: true, facing: 0, gait: 0, knockTime: 0, deadTime: 0, beat: null, held: false };
  const options = { runningLean: false, seen: true, turnRate: 22, rise: 1, floor: 0 };
  assert.ok(view.startAction('roll', 0.36, 0.12));
  view.sync(0.42, pose, options);
  const support = hips.position.clone();
  assert.ok(support.y < 0.79);
  for (let i: number = 0; i < 51; ++i) {
    view.sync(1 / 60, { ...pose, held: true, tempo: 0 }, options);
    assert.ok(hips.position.distanceTo(support) < 1e-6);
    assert.ok(sword.holder.localToWorld(sword.tip.clone()).y > 0.05);
  }
  view.sync(1 / 60, pose, options);
  assert.ok(hips.position.y < 0.79);
  assert.ok(sword.holder.localToWorld(sword.tip.clone()).y > 0.05);
  view.dispose();
});

void test('a hidden windup returns on the same damage tick with the original lunge distance', (): void => {
  for (const hz of [30, 60, 120]) {
    const clip = new AnimationClip('Sword_Combo_A', 1.4, []);
    const rig = duelist(clip);
    const hips = must(rig.model.getObjectByName('pelvis'), 'pelvis');
    const base = hips.position.clone();
    const view = createActorView(rig, 1, 0, undefined, undefined, true);
    const wind: number = 0.14;
    const pose: ActorPose = { pos: { x: 0, z: 0 }, motion: 'still', busy: true, facing: 0, gait: 0, knockTime: 0, deadTime: 0, beat: null, held: false };
    assert.ok(view.startAction('attack', wind, 0.19));
    const action = must(rig.mixer.existingAction(clip), 'swing');
    for (let i: number = 1; i <= Math.ceil(hz * wind); i++) {
      const arcLeft: number = Math.max(0, wind - i / hz);
      const seen: boolean = arcLeft === 0;
      view.sync(1 / hz, { ...pose, arcLeft }, { swordRange: seen ? 0 : 2.8, runningLean: false, seen, turnRate: 22, rise: 1, floor: 0 });
      if (!seen) assert.ok(Math.abs(action.time) < 1e-6 && hips.position.equals(base));
    }
    assert.ok(Math.abs(action.time - 0.252) < 1e-6);
    assert.ok(hips.position.distanceTo(base) > 0.5);
    view.dispose();
  }
});

void test('Shoulder Through keeps its blade clearance, support and return turn through culling', (): void => {
  const animation: string = 'roll_dodge_roll_shoulder';
  const rig = duelist(new AnimationClip('Roll', 1, []), animation, 0.6);
  const hips = must(rig.model.getObjectByName('pelvis'), 'pelvis');
  const hand = must(rig.model.getObjectByName('hand_r'), 'hand');
  bone(hips, 'ball_l', 0.13, -0.91, 0);
  bone(hips, 'ball_r', -0.13, -0.91, 0);
  hand.rotation.x = 1.55;
  const sword = must(heldBlade(rig), 'sword');
  const view = createActorView(rig, 1, 0, undefined, undefined, true);
  assert.ok(view.startAction(animation, 0.36, 0.12));
  for (let i: number = 1; i <= 40; ++i) {
    const pose: ActorPose = { pos: { x: 0, z: 0 }, motion: i <= 21 ? 'dash' : 'still', busy: i <= 28, facing: 0, gait: 0, knockTime: 0, deadTime: 0, beat: null, held: false };
    view.sync(1 / 60, pose, { runningLean: !pose.busy, seen: i >= 22, look: { x: 0, z: -2 }, turnRate: 22, rise: 1, floor: 0 });
    if (i === 22) {
      assert.ok(hips.position.y < 0.79);
      assert.ok(sword.holder.localToWorld(sword.tip.clone()).y > 0.05);
    }
  }
  assert.ok(Math.abs(view.rig.root.rotation.y - Math.PI) < 1e-6);
  view.dispose();
});

void test('the primary swing range prefers an aligned, living foe on the same floor', (): void => {
  const world = shapeArena([]);
  const hero = world.player;
  hero.action = { skill, phase: 'windup', timeLeft: 0.08, windup: 0.14, recovery: 0.2, direction: { x: 0, z: 1 }, target: null, travelSpeed: 0, travelLeft: 0, slot: 0, elapsed: 0, goal: null, turned: 0, steeredAt: 0 };
  dummy(world, offset(1, 0.1));
  dummy(world, offset(0, 5));
  const target = dummy(world, offset(0, 2.7));
  target.spawnTime = 0;
  assert.ok(Math.abs(swordRange(world, hero) - 2.7) < 1e-6);
  target.sealed = true;
  assert.equal(swordRange(world, hero), 0);
  target.sealed = false;
  target.alive = false;
  assert.equal(swordRange(world, hero), 0);
  const rival = { ...shapeArena([]).player, id: world.nextId++, party: hero.party + 1, pos: offset(0, 2.3) };
  const ally = { ...shapeArena([]).player, id: world.nextId++, party: hero.party, pos: offset(0, 1.2) };
  world.heroes.push(rival, ally);
  assert.ok(Math.abs(swordRange(world, hero) - 2.3) < 1e-6);
  hero.action = { ...hero.action, skill: must(content.skills.get('dodge_roll_shoulder'), 'shoulder') };
  assert.equal(rollThreat(hero, [], world.heroes), rival.pos);
  rival.alive = false;
  assert.equal(rollThreat(hero, [], world.heroes), null);
});

void test('a roll lifts the trailing toes, carries the tip above the floor and rolls over the back', (): void => {
  const clip = new AnimationClip('Roll', 1, []);
  const rig = duelist(clip);
  const hips = must(rig.model.getObjectByName('pelvis'), 'pelvis');
  const hand = must(rig.model.getObjectByName('hand_r'), 'wrist');
  const toe = bone(hips, 'ball_l', 0.13, -0.91, 0);
  bone(hips, 'ball_r', -0.13, -0.91, 0);
  const sword = must(heldBlade(rig), 'sword');
  const action = rig.mixer.clipAction(clip).play();
  const roll = must(heroClearance(rig, 1), 'roll');
  roll.start(action);
  const lift: number = 2.07;
  rig.root.position.y = lift;
  const point = (): Vector3 => sword.holder.localToWorld(sword.tip.clone());
  action.time = 0.055;
  roll.apply(lift, true);
  assert.ok(toe.getWorldPosition(new Vector3()).y > lift + 0.08);
  roll.restore();
  assert.equal(hips.position.y, 0.89);
  action.time = 0.335;
  hips.position.y = 0.16;
  hand.rotation.x = 1.16;
  const wrist = hand.quaternion.clone();
  const seat = sword.holder.position.clone();
  assert.ok(point().y < lift - 0.3);
  roll.apply(lift, true);
  assert.ok(point().y > lift + 0.08);
  assert.ok(sword.holder.position.equals(seat));
  roll.restore();
  assert.ok(hand.quaternion.equals(wrist));
  action.time = 0.47;
  roll.apply(lift, true);
  assert.ok(hips.position.y > 0.28 && hips.position.y < 0.31);
  roll.restore();
  assert.equal(hips.position.y, 0.16);
  action.enabled = false;
  roll.apply(lift, true);
  assert.ok(hand.quaternion.equals(wrist));
  assert.equal(hips.position.y, 0.16);
  for (const swing of ['Sword_Slam', 'Sword_Combo_C']) {
    const attack = rig.mixer.clipAction(new AnimationClip(swing, 1, [])).play();
    attack.time = 0.29;
    roll.start(attack);
    roll.apply(lift, true);
    assert.ok(point().y > lift + 0.03 && point().y < lift + 0.05);
    assert.ok(sword.holder.position.equals(seat));
    assert.equal(hips.position.y, 0.16);
    roll.restore();
    assert.ok(hand.quaternion.equals(wrist));
  }
  rig.dispose();
});

void test('pressure leaves the blade for a confirmed distant impact and clears by itself', (): void => {
  const scene = new Scene();
  const fx = createTransients(scene);
  const impact: WorldEvent = { type: 'skill_impact', actorId: 7, team: 'player', skill, origin: { x: 2, z: 4 }, direction: { x: 0, z: 1 }, hits: 1, echo: false };
  const hit: WorldEvent = { type: 'damage', targetId: 9, sourceId: 7, targetTeam: 'monster', amount: 123, crit: false, killed: false, pos: { x: 2, z: 5.8 }, direction: { x: 0, z: 1 }, skill, burn: false, shoveGraced: false };
  const tint = new Color(0xddfeff);
  bladePressure(fx.add, impact, [hit], tint);
  bladePressure(fx.add, impact, [{ ...hit, pos: { x: 2, z: 7 }, sourceId: 8 }], tint);
  assert.equal(scene.children.length, 0);
  bladePressure(fx.add, impact, [{ ...hit, pos: { x: 2, z: 7 } }], tint);
  const wave = must(scene.children[0], 'pressure');
  const start: number = wave.scale.z;
  fx.update(0.08);
  assert.ok(wave.scale.z > start);
  fx.update(0.1);
  assert.equal(wave.parent, null);
});

function at(link: Object3D): Vector3 {
  return link.getWorldPosition(new Vector3());
}

function bend([hip, knee, boot]: readonly [Bone, Bone, Bone]): number {
  return at(knee).sub(at(hip)).angleTo(at(boot).sub(at(knee)));
}

void test('the airborne sword roll brings the leading knee in first and rejoins the authored landing', (): void => {
  const clip = new AnimationClip('Roll', 1, []);
  const rig = duelist(clip);
  const hips = must(rig.model.getObjectByName('pelvis'), 'hips');
  hips.rotation.x = 1.65;
  const build = (side: string, x: number): readonly [Bone, Bone, Bone] => {
    const thigh = bone(hips, 'thigh_' + side, x, 0, 0);
    const shin = bone(thigh, 'calf_' + side, 0, -0.49, 0.01);
    const foot = bone(shin, 'foot_' + side, 0, -0.5, -0.01);
    bone(foot, 'ball_' + side, 0, 0.16, 0);
    return [thigh, shin, foot];
  };
  const left = build('l', 0.11);
  const right = build('r', -0.11);
  const pose = must(heroClearance(rig, 1), 'clearance');
  const action = rig.mixer.clipAction(clip).play();
  pose.start(action);
  const start = at(right[2]);
  for (const phase of [0.127, 0.262, 0.39, 0.47]) {
    action.time = phase;
    pose.apply(0, false);
    assert.ok(at(right[2]).distanceTo(start) < 1e-6);
    pose.apply(0, true);
    if (phase === 0.262) {
      assert.ok(bend(right) > 1.3 && bend(right) < 1.5);
      assert.ok(bend(left) > 0.5 && bend(left) < 0.7);
      assert.ok(at(right[2]).y > at(left[2]).y + 0.1);
    } else assert.ok(bend(left) < 0.08 && bend(right) < 0.08);
    pose.restore();
    assert.ok(at(right[2]).distanceTo(start) < 1e-6);
  }
  action.time = 0.262;
  pose.start(null);
  pose.apply(0, true);
  assert.ok(at(right[2]).distanceTo(start) < 1e-6);
  pose.start(action);
  pose.apply(0, true);
  assert.ok(bend(right) > 1.3);
  pose.restore();
  left[1].rotation.x = right[1].rotation.x = 1.5;
  const folded = bend(left);
  const knee = at(left[1]).sub(at(hips));
  const sole = at(left[2]).sub(at(hips));
  action.time = 0.47;
  pose.apply(0, true);
  assert.ok(bend(left) > bend(right) + 0.2 && bend(right) > folded + 0.2);
  assert.ok(at(left[1]).sub(at(hips)).distanceTo(knee) > 0.05);
  pose.restore();
  action.time = 0.5;
  pose.apply(0, true);
  assert.ok(at(left[1]).sub(at(hips)).distanceTo(knee) < 1e-6 && bend(left) > folded);
  pose.restore();
  action.time = 0.531;
  pose.apply(0, true);
  assert.ok(at(left[2]).sub(at(hips)).distanceTo(sole) < 1e-6);
  pose.restore();
  rig.dispose();
});

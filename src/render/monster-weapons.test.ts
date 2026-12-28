import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BoxGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, ShaderMaterial, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigDef, SkillDef } from '../../sim/content/types.ts';
import type { ActionState } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { createBladeSwings, type BladeSwings } from './blade-swings.ts';
import { instantiateRig, type CharacterLibrary, type LoadedRig, type RigInstance } from './character-loader.ts';
import { MONSTER_WEAPONS } from './monster-weapons.ts';

const content = loadContent();
const BRUTE = 42;
const DT = 1 / 60;

function brute(): RigInstance {
  const def: RigDef = must(content.rigs.get('unfinished_heavy'), 'heavy');
  const template: Group = new Group();
  const hand: Bone = new Bone();
  hand.name = must(def.sockets['hand_r'], 'hand').bone;
  template.add(hand);
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const loaded: LoadedRig = { def, template, clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const hammer: Mesh = new Mesh(new BoxGeometry(0.2, 1.6, 0.2), new MeshStandardMaterial());
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map([['raider_maul', { def: must(content.attachments.get('raider_maul'), 'maul'), template: hammer }]]), wearables: new Map() };
  const rig: RigInstance = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  rig.setGear(['raider_maul']);
  return rig;
}

function attack(time: number, name: string = 'brute_haymaker'): ActionState {
  const skill: SkillDef = must(content.skills.get(name), name);
  return { skill, phase: time < 0 ? 'windup' : 'recovery', timeLeft: time < 0 ? -time : skill.recovery - time, windup: skill.windup, recovery: skill.recovery, direction: { x: 0, z: 1 }, target: null, travelSpeed: 0, travelLeft: 0, slot: null, elapsed: skill.windup + time, goal: null, turned: 0, steeredAt: 0 };
}

interface Setup {
  readonly rig: RigInstance;
  readonly swings: BladeSwings;
  readonly parent: Group;
  readonly step: (time: number, x: number, skill?: string) => void;
  readonly seen: () => number;
  readonly dispose: () => void;
}

function setup(): Setup {
  const parent: Group = new Group();
  const swings = createBladeSwings(parent);
  const rig: RigInstance = brute();
  const step = (time: number, x: number, skill?: string): void => {
    rig.root.position.x = x;
    swings.monsters.show({ id: BRUTE, alive: true, action: attack(time, skill) }, rig);
    swings.monsters.finish(DT);
  };
  return {
    rig, swings, parent, step,
    seen: (): number => parent.children.filter((child: Object3D): boolean => child.visible).length,
    dispose(): void {
      swings.monsters.clear();
      rig.dispose();
    },
  };
}

void test('a windup catches the moving maul and an interruption before release leaves no arc', (): void => {
  const { step, swings, seen, parent, dispose } = setup();
  step(-MONSTER_WEAPONS.signal * 2, 0);
  assert.equal(seen(), 0);
  step(-0.24, 0);
  assert.equal(seen(), 1);
  const glint = parent.children.find((child: Object3D): boolean => child.visible);
  assert.ok(glint instanceof Mesh && glint.material instanceof ShaderMaterial);
  const tip: unknown = glint.material.uniforms['uTip']?.value;
  assert.ok(tip instanceof Vector3);
  const before: number = tip.x;
  const point = must(swings.monsters.tip(BRUTE), 'current point');
  assert.ok(point.distanceTo(tip) < 1e-5);
  step(-0.22, 1);
  assert.ok(Math.abs(tip.x - before - 1) < 1e-6);
  assert.equal(point.x, before);
  assert.equal(swings.monsters.tip(BRUTE + 1), null);
  assert.equal(swings.drew(BRUTE), false);
  swings.monsters.finish(DT);
  assert.equal(seen(), 0);
  dispose();
  assert.equal(parent.children.length, 0);
});

void test('a fast weapon takes over the slash, leaves a short afterimage, and reuses its meshes', (): void => {
  const { step, parent, seen, swings, dispose } = setup();
  step(-0.1, 0);
  step(-0.07, 0.4);
  assert.equal(swings.drew(BRUTE), true);
  assert.equal(swings.drew(BRUTE + 1), false);
  assert.equal(seen(), 2);
  step(0.01, 1);
  assert.equal(seen(), 1);
  swings.monsters.finish(DT);
  assert.equal(seen(), 1);
  for (let tick: number = 0; tick < 30; tick++) swings.monsters.finish(DT);
  assert.equal(seen(), 0);
  assert.equal(swings.drew(BRUTE), false);
  const kept = [...parent.children];
  step(-0.23, 3);
  assert.equal(seen(), 1);
  assert.deepEqual(parent.children, kept);
  dispose();
});

void test('stationary weapons, empty hands and ranged casts keep the original skill effects', (): void => {
  const { step, rig, seen, swings, dispose } = setup();
  step(-0.1, 0);
  step(-0.08, 0);
  assert.equal(swings.drew(BRUTE), false);
  step(-0.1, 0, 'thrower_stone');
  step(-0.08, 1, 'thrower_stone');
  assert.equal(swings.drew(BRUTE), false);
  rig.setGear([]);
  step(-0.15, 0);
  step(-0.12, 1);
  assert.equal(seen(), 0);
  assert.equal(swings.drew(BRUTE), false);
  dispose();
});

void test('a healing pulse never warns of a hostile strike and a late weapon cannot double a fallback arc', (): void => {
  const { step, seen, swings, dispose } = setup();
  step(-0.2, 0, 'echo_healing_pulse');
  step(-0.1, 2, 'echo_healing_pulse');
  assert.equal(seen(), 0);
  step(-0.05, 0);
  step(-0.02, 0);
  assert.equal(swings.drew(BRUTE), false);
  step(0.01, 0.4);
  step(0.03, 0.9);
  assert.equal(swings.drew(BRUTE), false);
  assert.equal(seen(), 0);
  dispose();
});

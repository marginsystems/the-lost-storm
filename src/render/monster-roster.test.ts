import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { AnimationClip, BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { ARENA_CENTRE, ARENA_CONTENT, arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import type { LoadedRig } from './character-loader.ts';
import { createGhostUniforms, type GhostUniforms } from './ghost-material.ts';
import { createLeavingEchoes, LEAVING_ECHOES } from './leaving-echoes.ts';
import { createMonsterRoster, MONSTER_ROSTER, type MonsterEntry, type MonsterRoster } from './monster-roster.ts';

const BARE: Content = {
  ...ARENA_CONTENT,
  baseLayers: new Map(),
  monsters: new Map([...ARENA_CONTENT.monsters].map(([id, def]) => [id, { ...def, wear: [], gear: [] }])),
};

interface Stage {
  readonly world: World;
  readonly scene: Scene;
  readonly monster: MonsterState;
  readonly roster: MonsterRoster;
  readonly missing: string[];
  readonly reported: string[];
}

function loaded(def: RigDef): LoadedRig {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial()));
  const clip: AnimationClip = new AnimationClip('idle', 1, []);
  return { def, template, clips: { idle: clip, run: clip, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
}

function stage(t: TestContext): Stage {
  const previous: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value: { location: { search: '' } }, configurable: true });
  t.after((): void => {
    if (previous === undefined) Reflect.deleteProperty(globalThis, 'window');
    else Object.defineProperty(globalThis, 'window', previous);
  });
  const world: World = arena(5, BARE);
  const monster: MonsterState = place(world, 'mended', ARENA_CENTRE);
  const rig: LoadedRig = loaded(must(world.content.rigs.get(monster.def.rig), 'rig'));
  const missing: string[] = [];
  const reported: string[] = [];
  const scene: Scene = new Scene();
  const roster: MonsterRoster = createMonsterRoster(scene, { rigs: new Map([[rig.def.id, rig]]), wearables: new Map(), attachments: new Map() }, world.content, false, { now: (): number => 0, next: (): Promise<void> => Promise.resolve() }, {
    heroRigId: (): string => rig.def.id,
    unloaded: (): string[] => [...missing],
    stillMissing: (_id: number, _def: string, pieces: string): void => { reported.push(pieces); },
  });
  return { world, scene, monster, roster, missing, reported };
}

void test('a complete body goes back to the pool and is worn by the next monster of its kind', (t: TestContext): void => {
  const { world, monster, roster } = stage(t);
  const first: MonsterEntry = must(roster.entryFor(world, monster, true), 'a body');
  assert.equal(roster.entryFor(world, monster, true), first);
  roster.retireAll();
  assert.equal(roster.get(monster.id), undefined);
  const next: MonsterState = place(world, 'mended', ARENA_CENTRE);
  assert.equal(must(roster.entryFor(world, next, true), 'a second body').view, first.view);
});

void test('a body missing a piece is reported once, after the wait, and swapped when the piece arrives', (t: TestContext): void => {
  const { world, monster, roster, missing, reported } = stage(t);
  missing.push('hood');
  const entry: MonsterEntry = must(roster.entryFor(world, monster, true), 'a body');
  assert.ok(entry.partial);
  assert.equal(roster.rebuilt(monster, entry, world.time), entry);
  assert.deepEqual(reported, []);
  const late: number = world.time + MONSTER_ROSTER.warnWearAfter;
  roster.rebuilt(monster, entry, late);
  roster.rebuilt(monster, entry, late + 1);
  assert.deepEqual(reported, ['hood']);
  missing.length = 0;
  const whole: MonsterEntry = roster.rebuilt(monster, entry, late + 2);
  assert.equal(whole.partial, false);
  assert.equal(must(whole.swap, 'a swap').old, entry.view);
  assert.equal(roster.get(monster.id), whole);
});

void test('an echo that leaves fades all the way out before its body is retired', (t: TestContext): void => {
  const { world, monster, roster } = stage(t);
  const entry: MonsterEntry = must(roster.entryFor(world, monster, true), 'a body');
  const ghost: GhostUniforms = createGhostUniforms(new Color(0xffffff), 1);
  const retired: MonsterEntry[] = [];
  const leaving = createLeavingEchoes((gone: MonsterEntry): void => { retired.push(gone); });
  ghost.dissolve.value = 0.5;
  leaving.add(entry, ghost);
  leaving.step(LEAVING_ECHOES.leaveTime / 4);
  assert.ok(Math.abs(ghost.dissolve.value - 0.75) < 1e-9);
  assert.deepEqual(retired, []);
  leaving.step(LEAVING_ECHOES.leaveTime / 4);
  assert.deepEqual(retired, [entry]);
  leaving.add(entry, ghost);
  leaving.retireAll();
  leaving.step(LEAVING_ECHOES.leaveTime);
  assert.equal(retired.length, 2);
});

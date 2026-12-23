import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { AnimationClip, BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, type Object3D } from 'three';
import type { RigDef } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { createActors } from './actors.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';

const DT: number = 1 / 60;

function loaded(def: RigDef): LoadedRig {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial()));
  const clip: AnimationClip = new AnimationClip('idle', 1, []);
  return { def, template, clips: { idle: clip, run: clip, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
}

function lean(body: Object3D): number {
  return Math.abs(body.rotation.x) + Math.abs(body.rotation.z);
}

void test('a blow that lands while a stand-in gives way to the real body moves both of them', (t: TestContext): void => {
  const previous: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value: { location: { search: '' } }, configurable: true });
  t.after((): void => {
    if (previous === undefined) Reflect.deleteProperty(globalThis, 'window');
    else Object.defineProperty(globalThis, 'window', previous);
  });
  t.mock.method(console, 'warn', (): void => {});
  const world: World = shapeArena([]);
  const foe: MonsterState = dummy(world, offset(3, 0));
  foe.spawnTime = 0;
  world.monsters = [foe];
  const hero: LoadedRig = loaded(must(world.content.rigs.get(heroRig(world.content, world.player.hero)), 'hero rig'));
  const rigs: Map<string, LoadedRig> = new Map<string, LoadedRig>([[hero.def.id, hero]]);
  const library: CharacterLibrary = { rigs, wearables: new Map(), attachments: new Map() };
  const scene: Scene = new Scene();
  const actors = createActors(scene, library, world, false, undefined, null, { now: (): number => 0, next: (): Promise<void> => Promise.resolve() });
  actors.sync(DT, world, null);
  const own: RigDef = must(world.content.rigs.get(foe.def.rig), 'enemy rig');
  rigs.set(own.id, loaded(own));
  actors.sync(DT, world, null);
  const bodies: Object3D[] = scene.children.filter((child: Object3D): boolean => Math.hypot(child.position.x - foe.pos.x, child.position.z - foe.pos.z) < 1e-6 && child.scale.x > 0 && child.children.length > 0);
  assert.equal(bodies.length, 2);
  for (const body of bodies) assert.ok(lean(body) < 1e-6);
  const skill = must(world.content.skills.get('cleave'), 'cleave');
  const blow: WorldEvent = { type: 'damage', targetId: foe.id, sourceId: world.player.id, targetTeam: 'monster', amount: 100, crit: false, killed: false, pos: { ...foe.pos }, direction: { x: 1, z: 0 }, skill, burn: false, staggered: true, shoveGraced: false };
  actors.handle([blow], world);
  actors.sync(DT, world, null);
  for (const body of bodies) assert.ok(lean(body) > 0.01, `leans ${lean(body)}`);
});

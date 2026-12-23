import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { Object3D } from 'three';
import { AnimationClip, Bone, BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, VectorKeyframeTrack } from 'three';
import type { RigDef } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { createActors, type Actors } from './actors.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { KNEEL } from './monster-kneel.ts';

const DT: number = 1 / 60;
const HEIGHT = { knee: 0.5, stand: 1 } as const;

function hipsClip(name: string, from: number, to: number): AnimationClip {
  return new AnimationClip(name, 1, [new VectorKeyframeTrack('pelvis.position', [0, 1], [0, from, 0, 0, to, 0])]);
}

function loaded(def: RigDef): LoadedRig {
  const template: Group = new Group();
  const pelvis: Bone = new Bone();
  pelvis.name = 'pelvis';
  template.add(pelvis, new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial()));
  const idle: AnimationClip = hipsClip('idle', HEIGHT.stand, HEIGHT.stand);
  return { def, template, clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: hipsClip('rise', HEIGHT.knee, HEIGHT.stand), actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
}

interface Scenery {
  readonly world: World;
  readonly foe: MonsterState;
  readonly step: (frames: number) => void;
  readonly hips: (of: MonsterState) => number;
}

function stage(t: TestContext, kneels: boolean): Scenery {
  const previous: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value: { location: { search: '' } }, configurable: true });
  t.after((): void => {
    if (previous === undefined) Reflect.deleteProperty(globalThis, 'window');
    else Object.defineProperty(globalThis, 'window', previous);
  });
  const world: World = shapeArena([]);
  const foe: MonsterState = dummy(world, offset(0, 0));
  foe.spawnTime = 0;
  world.monsters = [foe];
  world.player.pos = { x: foe.pos.x + foe.def.aggroRadius + KNEEL.sense + KNEEL.uneven + 1, z: foe.pos.z };
  const own: RigDef = must(world.content.rigs.get(foe.def.rig), 'enemy rig');
  const hero: RigDef = must(world.content.rigs.get(heroRig(world.content, world.player.hero)), 'hero rig');
  const library: CharacterLibrary = { rigs: new Map([[hero.id, loaded(hero)], [own.id, loaded({ ...own, kneels })]]), wearables: new Map(), attachments: new Map() };
  const scene: Scene = new Scene();
  const actors: Actors = createActors(scene, library, world, false, undefined, null, { now: (): number => 0, next: (): Promise<void> => Promise.resolve() });
  return {
    world,
    foe,
    step(frames: number): void {
      for (let frame: number = 0; frame < frames; frame += 1) actors.sync(DT, world, null);
    },
    hips(of: MonsterState): number {
      const body: Object3D = must(scene.children.find((child: Object3D): boolean => Math.hypot(child.position.x - of.pos.x, child.position.z - of.pos.z) < 1e-6 && child.getObjectByName('pelvis') !== undefined), 'body');
      return must(body.getObjectByName('pelvis'), 'hips').position.y;
    },
  };
}

void test('an enemy that was there when the zone loaded kneels in the dark, and stands before the player is near enough to wake it', (t: TestContext): void => {
  const { world, foe, step, hips } = stage(t, true);
  step(30);
  assert.ok(hips(foe) < HEIGHT.knee + 0.1, `kneels at ${hips(foe)}`);
  world.player.pos = { x: foe.pos.x + foe.def.aggroRadius + KNEEL.sense - KNEEL.uneven - 0.1, z: foe.pos.z };
  step(Math.ceil(KNEEL.span / DT) + 40);
  assert.ok(Math.abs(hips(foe) - HEIGHT.stand) < 0.01, `stands at ${hips(foe)}`);
});

void test('an enemy that arrives later comes in on its feet', (t: TestContext): void => {
  const { world, step, hips } = stage(t, true);
  step(2);
  const zone: World['zone'] = world.zone;
  const late: MonsterState = dummy(world, offset(0, 3));
  world.zone = zone;
  assert.ok(world.monsters.includes(late));
  step(30);
  assert.ok(Math.abs(hips(late) - HEIGHT.stand) < 0.01, `stands at ${hips(late)}`);
});

void test('a rig that does not kneel stands, whatever its rise clip is for', (t: TestContext): void => {
  const { foe, step, hips } = stage(t, false);
  step(30);
  assert.ok(Math.abs(hips(foe) - HEIGHT.stand) < 0.01);
});

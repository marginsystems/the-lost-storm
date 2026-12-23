import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { AnimationClip, BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import type { Object3D } from 'three';
import { DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { chooseHero } from '../../sim/hero.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import type { Actors } from './actors.ts';
import { createActors } from './actors.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import type { FramePacer } from './paced-work.ts';

const PACER: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };

function loaded(def: RigDef): LoadedRig {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial()));
  const clip: AnimationClip = new AnimationClip('idle', 1, []);
  return { def, template, clips: { idle: clip, run: clip, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
}

function undressed(content: Content): Content {
  return {
    ...content,
    wearables: new Map(),
    baseLayers: new Map(),
    rigs: new Map([...content.rigs].map(([id, def]): [string, RigDef] => [id, { ...def, base: [] }])),
    npcs: new Map([...content.npcs].map(([id, def]) => [id, { ...def, wear: [], gear: [] }])),
    monsters: new Map([...content.monsters].map(([id, def]) => [id, { ...def, wear: [], gear: [] }])),
  };
}

function withWindow(t: TestContext): void {
  const previous: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value: { location: { search: '' } }, configurable: true });
  t.after((): void => {
    if (previous === undefined) Reflect.deleteProperty(globalThis, 'window');
    else Object.defineProperty(globalThis, 'window', previous);
  });
  t.mock.method(console, 'warn', (): void => undefined);
}

function stageOf(warmed: Object3D[]): { readonly world: World; readonly actors: Actors } {
  const content: Content = undressed(loadContent());
  const world: World = createWorld(content, { seed: 7, save: null, opening: true, hero: 'man' });
  const rigs: Map<string, LoadedRig> = new Map([...content.rigs].map(([id, def]): [string, LoadedRig] => [id, loaded(def)]));
  const library: CharacterLibrary = { rigs, wearables: new Map(), attachments: new Map() };
  const warm = (roots: readonly Object3D[]): Promise<void> => {
    warmed.push(...roots);
    return Promise.resolve();
  };
  return { world, actors: createActors(new Scene(), library, world, false, undefined, null, PACER, null, warm) };
}

void test('the hero chosen before an area is raised stands in it before it is warmed, and the first live frame builds no new body', async (t: TestContext): Promise<void> => {
  withWindow(t);
  const { world, actors } = stageOf([]);
  const before: Object3D = actors.hero();
  assert.equal(chooseHero(world, 'woman', DEFAULT_APPEARANCE), true);
  await actors.prepareZone(world);
  const stood: Object3D = actors.hero();
  assert.notEqual(stood, before);
  assert.notEqual(stood.parent, null);
  assert.equal(before.parent, null);
  assert.equal(chooseHero(world, 'woman', DEFAULT_APPEARANCE), true);
  actors.handle([{ type: 'character_changed' }], world);
  assert.equal(actors.hero(), stood);
});

void test('a hero chosen for an area that already stands is warmed as the body that will be shown', async (t: TestContext): Promise<void> => {
  withWindow(t);
  const warmed: Object3D[] = [];
  const { world, actors } = stageOf(warmed);
  chooseHero(world, 'woman');
  await actors.prepareHero(world);
  assert.deepEqual(warmed, [actors.hero()]);
});

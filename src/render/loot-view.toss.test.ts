import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, PerspectiveCamera, Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { AttachmentDef, Content, ItemBaseDef } from '../../sim/content/types.ts';
import type { GroundItem, ItemInstance, World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import type { CharacterLibrary, LoadedAttachment } from './character-library.ts';
import { CONTACT_SHADOW_NAME } from './contact-shadow.ts';
import { DROP_TOSS } from './drop-toss.ts';
import type { FindStage } from './find-ready.ts';
import { createLootView, type LootView } from './loot-view.ts';

const CONTENT: Content = loadContent();
const BASE: ItemBaseDef = must([...CONTENT.itemBases.values()].find((base: ItemBaseDef): boolean => base.ground.model === 'held' && base.visual !== null), 'a held item');
const STEP: number = 1 / 60;

interface Lying extends GroundItem {
  age: number;
}

type Shown = 'nothing' | 'only its light' | 'stand-in' | 'model';

interface Bench {
  readonly world: World;
  readonly view: LootView;
  readonly library: CharacterLibrary;
  readonly drop: Lying;
  readonly compiled: Object3D[];
  readonly link: () => void;
  readonly shown: () => Shown;
  readonly size: () => number;
}

function weapon(def: AttachmentDef): LoadedAttachment {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(0.1, 0.8, 0.05), new MeshStandardMaterial()));
  return { def, template };
}

function giveModel(library: CharacterLibrary): void {
  const id: string = must(BASE.visual, 'its model');
  library.attachments.set(id, weapon(must(CONTENT.attachments.get(id), id)));
}

function bench(): Bench {
  const world: World = worldIn(CONTENT, 'hall_of_time', 1);
  world.ground.length = 0;
  const item: ItemInstance = { uid: 1, base: BASE.id, rarity: 'common', level: 1, affixes: [], ledger: null };
  const drop: Lying = { id: 7, pos: { x: 11, z: 30 }, from: { x: 10, z: 30 }, content: { kind: 'item', item }, find: null, age: 0, kept: false };
  world.ground.push(drop);
  const compiled: Object3D[] = [];
  const links: (() => void)[] = [];
  const scene: Scene = new Scene();
  const stage: FindStage = {
    scene,
    camera: new PerspectiveCamera(),
    initTexture: (): void => undefined,
    strips: (): null => null,
    compileAsync: (target: Object3D): Promise<void> => {
      compiled.push(...target.children);
      return new Promise<void>((resolve: () => void): void => void links.push(resolve));
    },
  };
  const lying = (): Object3D | undefined => scene.children.find((child: Object3D): boolean => child.children.some((part: Object3D): boolean => part.name === CONTACT_SHADOW_NAME));
  const thing = (): Object3D | undefined => lying()?.children.find((part: Object3D): boolean => part.name !== CONTACT_SHADOW_NAME);
  const library: CharacterLibrary = { rigs: new Map(), attachments: new Map(), wearables: new Map() };
  const view: LootView = createLootView(scene, library, stage);
  return {
    world,
    view,
    library,
    drop,
    compiled,
    link: (): void => {
      for (const done of links.splice(0)) done();
    },
    size: (): number => thing()?.scale.x ?? 0,
    shown: (): Shown => {
      const seen: Object3D | undefined = thing();
      if (seen === undefined) return 'nothing';
      if (!seen.visible) return 'only its light';
      const parts: Object3D[] = [];
      seen.traverse((part: Object3D): void => void parts.push(part));
      return parts.some((part: Object3D): boolean => part instanceof Mesh && part.geometry instanceof BoxGeometry) ? 'model' : 'stand-in';
    },
  };
}

function settled(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
}

void test('a fresh drop is prepared out of sight and leaves the body only once it can be drawn', async (): Promise<void> => {
  const { world, view, library, drop, compiled, link, shown } = bench();
  giveModel(library);
  view.sync(world, []);
  assert.deepEqual([shown(), compiled.length], ['nothing', 0]);
  for (let frame: number = 0; frame < 6; frame += 1) {
    drop.age += STEP;
    view.sync(world, []);
  }
  assert.deepEqual([shown(), compiled.length, view.tossAge(drop)], ['nothing', 1, 0]);
  link();
  await settled();
  drop.age += STEP;
  view.sync(world, []);
  assert.deepEqual([shown(), view.tossAge(drop)], ['model', 0]);
  drop.age += STEP;
  view.sync(world, []);
  assert.ok(Math.abs(view.tossAge(drop) - STEP) < 1e-9);
});

void test('a drop whose model is slow lies there by its light and name after a moment, and the model grows in once it is prepared', async (): Promise<void> => {
  const { world, view, library, drop, compiled, link, shown, size } = bench();
  const pass = (seconds: number): void => {
    drop.age += seconds;
    world.time += seconds;
    view.sync(world, []);
  };
  view.sync(world, []);
  pass(DROP_TOSS.longestHold);
  assert.deepEqual([shown(), compiled.length, view.unseen(drop)], ['only its light', 0, false]);
  giveModel(library);
  pass(STEP);
  assert.deepEqual([shown(), compiled.length], ['only its light', 1]);
  link();
  await settled();
  pass(STEP);
  assert.deepEqual([shown(), compiled.length], ['model', 1]);
  const sizes: number[] = [size()];
  for (let frame: number = 0; frame < 60; frame += 1) {
    pass(STEP);
    sizes.push(size());
  }
  assert.ok((sizes[0] ?? 1) < 0.1 && sizes.at(-1) === 1, 'it starts small and ends at its own size');
  for (let frame: number = 1; frame < sizes.length; frame += 1) assert.ok(Math.abs((sizes[frame] ?? 0) - (sizes[frame - 1] ?? 0)) < 0.2, `frame ${frame} jumps`);
});

void test('a drop whose model never comes shows its stand-in in the end', (): void => {
  const { world, view, drop, shown } = bench();
  view.sync(world, []);
  drop.age = DROP_TOSS.longestHold;
  view.sync(world, []);
  drop.age = DROP_TOSS.longestBare - STEP;
  view.sync(world, []);
  assert.equal(shown(), 'only its light');
  drop.age = DROP_TOSS.longestBare;
  view.sync(world, []);
  assert.equal(shown(), 'stand-in');
});

import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { BoxGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, type Object3D, Scene, ShaderMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ItemBaseDef, RarityDef } from '../../sim/content/types.ts';
import type { GroundItem, ItemInstance, World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import type { CharacterLibrary } from './character-library.ts';
import { COINS } from './coin-fall.ts';
import { TOSS } from './loot-toss.ts';
import { createLootView, type LootView } from './loot-view.ts';

const CONTENT: Content = loadContent();
const BASE: ItemBaseDef = must([...CONTENT.itemBases.values()].find((base: ItemBaseDef): boolean => base.ground.model === 'held' && base.visual !== null), 'held gear');
const RARITY: RarityDef = must(CONTENT.rarities.find((rarity: RarityDef): boolean => rarity.marker === 'shaft'), 'gear with a beam');
const ITEM: ItemInstance = { uid: 1, base: BASE.id, rarity: RARITY.id, level: 1, affixes: [], ledger: null };

interface Drops {
  readonly world: World;
  readonly scene: Scene;
  readonly library: CharacterLibrary;
  readonly drop: GroundItem;
  readonly view: LootView;
}

function loadWeapon(library: CharacterLibrary): void {
  const id: string = must(BASE.visual, 'weapon model');
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(0.1, 0.8, 0.05), new MeshStandardMaterial()));
  library.attachments.set(id, { def: must(CONTENT.attachments.get(id), id), template });
}

function drops(content: GroundItem['content']): Drops {
  const world: World = worldIn(CONTENT, 'hall_of_time', 1);
  const scene: Scene = new Scene();
  const library: CharacterLibrary = { rigs: new Map(), attachments: new Map(), wearables: new Map() };
  const drop: GroundItem = { id: 7, pos: { x: 11, z: 30 }, from: { x: 10, z: 30 }, content, find: null, age: TOSS.rest, kept: false };
  world.ground = [drop];
  return { world, scene, library, drop, view: createLootView(scene, library) };
}

function lying(scene: Scene): Object3D {
  return must(scene.children.find((child: Object3D): boolean => child instanceof Group), 'ground model');
}

void test('a settled drop stops posing while its beam keeps shining, then moves and bounces again on a failed pickup', (t: TestContext): void => {
  const { world, scene, library, drop, view } = drops({ kind: 'item', item: ITEM });
  loadWeapon(library);
  view.sync(world, []);
  const group: Object3D = lying(scene);
  const place = t.mock.method(group.position, 'set');
  for (let frame: number = 0; frame < 120; frame += 1) {
    world.time += 1 / 60;
    drop.age += 1 / 60;
    assert.deepEqual(view.sync(world, []), []);
  }
  assert.equal(place.mock.callCount(), 0);
  const light = scene.children.find((child: Object3D): boolean => child instanceof InstancedMesh && child.material instanceof ShaderMaterial && child.visible);
  assert.ok(light instanceof InstancedMesh && light.material instanceof ShaderMaterial);
  assert.equal(light.material.uniforms['uTime']?.value, world.time);
  drop.pos = { x: 13, z: 31 };
  view.sync(world, []);
  assert.equal(group.position.x, 13);
  assert.equal(light.instanceMatrix.array[12], 13);
  drop.age = 0;
  view.sync(world, []);
  assert.equal(group.position.x, drop.from.x);
  drop.age = TOSS.flight / 2;
  assert.equal(view.sync(world, [])[0]?.kind, 'trail');
  drop.age = TOSS.flight;
  assert.equal(view.sync(world, [])[0]?.kind, 'land');
  drop.age = TOSS.rest;
  view.sync(world, []);
  assert.equal(group.position.x, drop.pos.x);
  world.ground = [];
  view.sync(world, []);
  assert.equal(group.parent, null);
});

void test('a late weapon can replace a settled stand-in, and a changed floor refreshes its height', (): void => {
  const { world, scene, library, view } = drops({ kind: 'item', item: ITEM });
  view.sync(world, []);
  const standIn: Object3D = lying(scene);
  loadWeapon(library);
  view.sync(world, []);
  const model: Object3D = lying(scene);
  assert.notEqual(model, standIn);
  const pivot: Object3D = must(model.children.find((child: Object3D): boolean => child instanceof Group), 'weapon pivot');
  world.zone = { ...world.zone, floorHeight: world.zone.floorHeight + 3 };
  view.sync(world, []);
  assert.equal(pivot.position.y, world.zone.floorHeight);
});

void test('coins finish their wobble after gear settles, follow a moved pile and still fly to the player', (): void => {
  const { world, scene, drop, view } = drops({ kind: 'gold', amount: 42 });
  view.sync(world, []);
  const coins = scene.children.find((child: Object3D): boolean => child instanceof InstancedMesh && child.material instanceof MeshStandardMaterial);
  assert.ok(coins instanceof InstancedMesh);
  const falling: number = coins.instanceMatrix.version;
  drop.age = COINS.rest;
  view.sync(world, []);
  assert.ok(coins.instanceMatrix.version > falling);
  const atRest: number = coins.instanceMatrix.version;
  view.sync(world, []);
  assert.equal(coins.instanceMatrix.version, atRest);
  drop.pos = { x: 17, z: 30 };
  view.sync(world, []);
  assert.ok(Math.abs((coins.instanceMatrix.array[12] ?? 0) - drop.pos.x) < 1);
  world.ground = [];
  world.time += 1 / 60;
  view.sync(world, [{ type: 'pickup', hero: world.player.id, ground: drop }]);
  assert.ok(coins.visible);
  for (let frame: number = 0; frame < 60; frame += 1) {
    world.time += 1 / 60;
    view.sync(world, []);
  }
  assert.equal(coins.visible, false);
});

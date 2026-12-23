import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { PerspectiveCamera, PointLight, Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { generateItem } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import type { ItemInstance, World, WorldEvent } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import type { Effects } from './effects.ts';
import { createEffects } from './effects.ts';
import { HIT_BURST } from './hit-burst.ts';
import { createIsoCamera } from './iso-camera.ts';
import type { BurstOptions } from './particles.ts';
import { isSpark } from './spark-spray.ts';

const content: Content = loadContent();

interface Stage {
  readonly effects: Effects;
  readonly scene: Scene;
  readonly dots: BurstOptions[];
  readonly world: World;
  readonly streaming: () => boolean;
}

function stage(detail: number = 1): Stage {
  const scene: Scene = new Scene();
  const dots: BurstOptions[] = [];
  const particles = { burst: (burst: BurstOptions): void => void dots.push({ ...burst }), setDensity: (): void => undefined, update: (): void => undefined, clear: (): void => undefined };
  const before: Set<Object3D> = new Set<Object3D>();
  const effects: Effects = createEffects(scene, particles, createIsoCamera(new PerspectiveCamera(), { width: 1720, height: 1000 }, (): boolean => false), (): void => undefined, (): boolean => false, (): boolean => false, (): number => detail);
  for (const child of scene.children) if (!child.visible) before.add(child);
  const world: World = worldIn(content, 'hall_of_time', 1);
  return { effects, scene, dots, world, streaming: (): boolean => [...before].some((child: Object3D): boolean => child.visible && child.renderOrder === HIT_BURST.order) };
}

function impactOf(skill: string, world: World): WorldEvent {
  return { type: 'skill_impact', actorId: world.player.id, team: 'player', skill: must(content.skills.get(skill), skill), origin: { ...world.player.pos }, direction: { x: 0, z: 1 }, hits: 0, echo: false };
}

void test('the first bolt leaves the hand in streaks and throws no small fast dots', (): void => {
  const { effects, dots, world, streaming } = stage();
  assert.equal(streaming(), false);
  effects.handle([impactOf('storm_bolt', world)], world);
  assert.equal(streaming(), true);
  assert.deepEqual(dots.filter(isSpark), []);
});

void test('the effects setting thins the streaks of a release and of a burst, down to none', (): void => {
  for (const skill of ['storm_bolt', 'thunderclap']) {
    const { effects, world, streaming } = stage(0);
    effects.handle([impactOf(skill, world)], world);
    assert.equal(streaming(), false, skill);
  }
});

void test('a burst of the ground throws its rays as streaks and keeps its dust soft', (): void => {
  const { effects, dots, world, streaming } = stage();
  effects.handle([impactOf('thunderclap', world)], world);
  assert.equal(streaming(), true);
  assert.deepEqual(dots.filter(isSpark), []);
  assert.ok(dots.length > 0);
});

void test('a level, a flask, a return to life and a kill streak rise in streaks and throw no small fast dots', (): void => {
  const moments: readonly ((world: World) => WorldEvent)[] = [
    (world: World): WorldEvent => ({ type: 'level_up', hero: world.player.id, level: 2 }),
    (world: World): WorldEvent => ({ type: 'flask_used', slot: 0, flask: 'life_flask', resource: 'life', pos: { ...world.player.pos } }),
    (world: World): WorldEvent => ({ type: 'player_respawn', hero: world.player.id }),
    (world: World): WorldEvent => ({ type: 'tailwind_rise', hero: world.player.id, tier: world.content.tailwind.tiers.length, points: 100 }),
  ];
  for (const moment of moments) {
    const { effects, dots, world, streaming } = stage();
    const event: WorldEvent = moment(world);
    effects.handle([event], world);
    assert.equal(streaming(), true, event.type);
    assert.deepEqual(dots.filter(isSpark), [], event.type);
  }
});

function lit(find: string | null, base: string = 'rusted_blade'): number {
  const { effects, scene, world } = stage();
  const item: ItemInstance = { ...must(generateItem(content, createRng(1), 1, 1, 'rusted_blade', 'common'), 'blade'), base };
  const { x, z } = world.player.pos;
  const lights = (): number => scene.children.filter((child: Object3D): boolean => child instanceof PointLight && child.position.x === x && child.position.z === z).length;
  const before: number = lights();
  effects.handle([{ type: 'pickup', hero: world.player.id, ground: { id: 1, pos: { ...world.player.pos }, from: { ...world.player.pos }, content: { kind: 'item', item }, find, age: 1, kept: false } }], world);
  return lights() - before;
}

void test('the weapon a hero finds lights them up where they stand, and an ordinary item only sheds gold', (): void => {
  assert.equal(lit(null), 0);
  assert.ok(lit('first_blade') > 0);
});

void test('the journal a hero finds is no weapon and lights nothing', (): void => {
  assert.ok(content.itemBases.has('worn_journal'));
  assert.equal(lit('first_choice', 'worn_journal'), 0);
});

void test('a spell laid on the ground still gathers as round motes, through the plain spray', (): void => {
  const { effects, dots, world, streaming } = stage();
  effects.handle([impactOf('storm_call', world)], world);
  assert.equal(streaming(), false);
  assert.equal(dots.length, 1);
  assert.equal(dots.every(isSpark), true);
});

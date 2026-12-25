import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ItemBaseDef } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import { droppedWear, type CharacterNeeds } from '../../sim/wear.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { GroundItem, ItemInstance, World, WorldEvent } from '../../sim/world/types.ts';
import { createFakeClock, createFakeTimers, settle, type FakeTimers } from '../../test/backend-support.ts';
import { dropGearListener, groundNeeds, type DropGear } from './drop-gear.ts';
import { retryDelay } from './keep-loading.ts';

const GLOVES: string = 'tanner_gloves';
const HOOD: string = 'wayfarer_hood';

interface Bench {
  readonly world: World;
  readonly asked: CharacterNeeds[];
  readonly warnings: string[];
  readonly timers: FakeTimers;
  readonly hear: (events: readonly WorldEvent[]) => void;
  shared: readonly GroundItem[];
  broken: boolean;
}

function bench(broken: boolean = false): Bench {
  const world: World = createWorld(loadContent(), { seed: 7, save: null });
  world.ground.length = 0;
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const gear: DropGear = {
    load: (needs: CharacterNeeds): Promise<void> => {
      state.asked.push(needs);
      return state.broken ? Promise.reject(new Error('offline')) : Promise.resolve();
    },
    warn: (message: string): void => void state.warnings.push(message),
    timers: timers.timers,
    shared: (): readonly GroundItem[] => state.shared,
  };
  const listening: { hear: Bench['hear'] | null } = { hear: null };
  const state: Bench = { world, asked: [], warnings: [], timers, hear: (events: readonly WorldEvent[]): void => listening.hear?.(events), shared: [], broken };
  listening.hear = dropGearListener(world, gear);
  return state;
}

function lying(id: number, base: string): GroundItem {
  const item: ItemInstance = { uid: id, base, rarity: 'common', level: 1, affixes: [], ledger: null };
  return { id, pos: { x: 0, z: 0 }, from: { x: 0, z: 0 }, content: { kind: 'item', item }, find: null, age: 0, kept: false };
}

function coins(id: number): GroundItem {
  return { id, pos: { x: 0, z: 0 }, from: { x: 0, z: 0 }, content: { kind: 'gold', amount: 5 }, find: null, age: 0, kept: false };
}

void test('a dropped piece asks for the very model the ground draws for the hero in play, and coins ask for nothing', (): void => {
  const content: Content = loadContent();
  const worn: readonly ItemBaseDef[] = [...content.itemBases.values()].filter((base: ItemBaseDef): boolean => base.dropWeight > 0 && base.ground.model === 'worn');
  assert.ok(worn.length > 0);
  for (const hero of content.player.heroes) {
    const needs: CharacterNeeds = groundNeeds(content, hero.id, [...worn.map((base: ItemBaseDef, at: number): GroundItem => lying(at + 1, base.id)), coins(0)]);
    assert.deepEqual([...needs.wearables].toSorted(), [...droppedWear(content, heroRig(content, hero.id))].toSorted());
    assert.equal(needs.attachments.size, 0);
    assert.equal(needs.rigs.size, 0);
  }
});

void test('what another player drops in the shared Hideout is asked for once, when it arrives', (): void => {
  const state: Bench = bench();
  state.hear([]);
  assert.equal(state.asked.length, 0);
  state.shared = [lying(-1, GLOVES)];
  state.hear([]);
  state.hear([]);
  assert.deepEqual(state.asked.map((needs: CharacterNeeds): number => needs.wearables.size), [1]);
});

void test('a drop is asked for once, and again by the next like it after its load failed', async (): Promise<void> => {
  const state: Bench = bench(true);
  state.hear([{ type: 'drop', ground: coins(1) }]);
  assert.equal(state.asked.length, 0);
  state.hear([{ type: 'drop', ground: lying(2, GLOVES) }]);
  await settle();
  assert.deepEqual([state.asked.length, state.warnings.length], [1, 1]);
  state.broken = false;
  state.hear([{ type: 'drop', ground: lying(3, GLOVES) }]);
  state.hear([{ type: 'drop', ground: lying(4, GLOVES) }]);
  assert.equal(state.asked.length, 2);
});

void test('a drop whose model failed to load is asked for again after a longer and longer pause, for as long as it lies there', async (): Promise<void> => {
  const state: Bench = bench(true);
  const [own, theirs]: readonly [GroundItem, GroundItem] = [lying(2, GLOVES), lying(-1, HOOD)];
  state.world.ground.push(own);
  state.shared = [theirs];
  state.hear([{ type: 'drop', ground: own }]);
  await settle();
  assert.equal(state.asked.length, 2);
  state.hear([]);
  assert.equal(state.asked.length, 2);
  await state.timers.advance(retryDelay(2));
  assert.deepEqual(state.asked.slice(2).map((needs: CharacterNeeds): number => needs.wearables.size), [2]);
  assert.ok((state.timers.nextDelay() ?? 0) > retryDelay(2));
  state.shared = [];
  state.broken = false;
  await state.timers.advance(retryDelay(3));
  assert.deepEqual(state.asked.slice(3).map((needs: CharacterNeeds): number => needs.wearables.size), [1]);
  assert.equal(state.timers.pending(), 0);
});

void test('a drop that is taken up before its model came is not asked for again', async (): Promise<void> => {
  const state: Bench = bench(true);
  state.shared = [lying(-1, GLOVES)];
  state.hear([]);
  await settle();
  state.shared = [];
  await state.timers.advance(retryDelay(1));
  assert.deepEqual([state.asked.length, state.timers.pending()], [1, 0]);
});

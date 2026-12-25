import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { Equipment, ItemInstance, World } from '../../sim/world/types.ts';
import { createFakeClock, createFakeTimers, settle, type FakeTimers } from '../../test/backend-support.ts';
import { bagFittings, createGearAhead, GEAR_AHEAD, type GearAhead } from './gear-ahead.ts';
import type { AheadPace } from './shaders-ahead.ts';

const content: Content = loadContent();

function item(base: string, uid: number, unidentified: boolean = false): ItemInstance {
  return { uid, base, rarity: 'magic', level: 2, affixes: [], ledger: null, ...(unidentified ? { unidentified } : {}) };
}

function carrying(...items: readonly ItemInstance[]): World {
  const world: World = createWorld(content, { seed: 7, save: null });
  world.player.inventory.fill(null);
  items.forEach((carried: ItemInstance, at: number): void => {
    world.player.inventory[at] = carried;
  });
  return world;
}

interface Bench {
  readonly ahead: GearAhead;
  readonly fitted: string[];
  readonly timers: FakeTimers;
  readonly warned: string[];
}

function bench(world: World, fit: (base: string) => Promise<boolean>): Bench {
  const fitted: string[] = [];
  const warned: string[] = [];
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const pacer = { next: (): Promise<void> => Promise.resolve(), now: (): number => 0 };
  const pace: AheadPace = { build: pacer, draw: pacer, links: 1 };
  const ahead: GearAhead = createGearAhead({
    wanted: (): readonly Equipment[] => bagFittings(world),
    place: (): string => world.zone.id,
    fit: (equipped: Equipment): Promise<boolean> => {
      const base: string = equipped.head?.base ?? equipped.feet?.base ?? '';
      fitted.push(base);
      return fit(base);
    },
    pace: (): AheadPace => pace,
    timers: timers.timers,
    warn: (message: string): void => void warned.push(message),
  });
  return { ahead, fitted, timers, warned };
}

async function retried(timers: FakeTimers, times: number): Promise<void> {
  if (times === 0) return;
  await timers.advance(GEAR_AHEAD.retryMs);
  await retried(timers, times - 1);
}

void test('each kind of gear in the bag is tried on over what is worn, once', (): void => {
  const world: World = carrying(item('circlet', 901), item('circlet', 902), item('strider_boots', 903));
  const fittings: readonly Equipment[] = bagFittings(world);
  assert.deepEqual(fittings.map(({ head, feet }: Equipment): (string | undefined)[] => [head?.base, feet?.base]), [
    ['circlet', world.player.equipped.feet?.base],
    [world.player.equipped.head?.base, 'strider_boots'],
  ]);
  assert.notEqual(fittings[0], world.player.equipped);
});

void test('an unidentified find, an empty place and a second of what is worn need no fitting', (): void => {
  const world: World = carrying(item('circlet', 901, true), item('lens_mask', 902));
  world.player.equipped.head = item('lens_mask', 903);
  assert.deepEqual(bagFittings(world), []);
});

void test('the bag is prepared one piece after another, and again when it changes', async (): Promise<void> => {
  const world: World = carrying(item('circlet', 901));
  const { ahead, fitted } = bench(world, (): Promise<boolean> => Promise.resolve(true));
  ahead.follow();
  ahead.follow();
  await settle();
  assert.deepEqual([...new Set<string>(fitted)], ['circlet']);
  const before: number = fitted.length;
  ahead.follow();
  await settle();
  assert.equal(fitted.length, before);
  world.player.inventory[1] = item('lens_mask', 902);
  ahead.follow();
  await settle();
  assert.ok(fitted.includes('lens_mask'));
});

void test('gear whose model has not arrived is tried again a few times and then left', async (): Promise<void> => {
  const { ahead, fitted, timers } = bench(carrying(item('circlet', 901)), (): Promise<boolean> => Promise.resolve(false));
  ahead.follow();
  await settle();
  await retried(timers, GEAR_AHEAD.retries + 3);
  assert.equal(fitted.length, GEAR_AHEAD.retries + 1);
  assert.equal(timers.pending(), 0);
});

void test('a piece that cannot be prepared is reported and tried again, and the rest of the bag is still prepared', async (): Promise<void> => {
  const world: World = carrying(item('circlet', 901), item('strider_boots', 902));
  let broken: boolean = true;
  const { ahead, fitted, timers, warned } = bench(world, (): Promise<boolean> => (broken && fitted.length === 1 ? Promise.reject(new Error('lost')) : Promise.resolve(true)));
  ahead.follow();
  await settle();
  assert.equal(warned.length, 1);
  assert.equal(fitted.length, 2);
  broken = false;
  await retried(timers, 1);
  assert.equal(fitted.length, 4);
  assert.equal(warned.length, 1);
  assert.equal(timers.pending(), 0);
});

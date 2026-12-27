import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { gearOptions, gearSession, trySlot } from './try-on-gear.ts';
import type { GearTrial, GearView } from './try-on-gear.ts';

const content = loadContent();

function piece(uid: number, base: string): ItemInstance {
  return { uid, base, level: 1, rarity: 'common', affixes: [], ledger: null };
}

function packed(): World {
  const world = createWorld(content, { seed: 1, save: null });
  world.player.hero = 'man';
  world.player.inventory.fill(null);
  world.player.inventory[0] = piece(11, 'the_millwheel');
  world.player.inventory[1] = piece(12, 'iron_helm');
  world.player.equipped.weapon = piece(13, 'stormsteel_sword');
  return world;
}

void test('a try-on copies only the chosen slot and a worn item can be taken out of the preview', (): void => {
  const world = packed();
  const before = structuredClone([world.player.equipped, world.player.inventory]);
  const options = gearOptions(world);
  const blade = must(options[0], 'blade');
  assert.equal(blade.alternative.weapon?.base, 'the_millwheel');
  assert.equal(blade.equipped.weapon?.base, 'stormsteel_sword');
  assert.equal(blade.wearing, false);
  const helm = must(options[1], 'helm');
  assert.equal(helm.alternative.head?.base, 'iron_helm');
  assert.equal(helm.alternative.weapon, world.player.equipped.weapon);
  const empty = must(options.find((option: GearTrial): boolean => option.item.uid === 13), 'worn sword');
  assert.equal(empty.wearing, true);
  assert.equal(empty.alternative.weapon, null);
  assert.notEqual(blade.equipped, world.player.equipped);
  assert.deepEqual([world.player.equipped, world.player.inventory], before);
});

void test('a fitting cannot disclose unidentified gear or try on an unknown item', (): void => {
  const world = packed();
  assert.equal(trySlot(world, { ...piece(1, 'the_millwheel'), unidentified: true }), null);
  assert.equal(trySlot(world, piece(2, 'absent')), null);
  assert.equal(trySlot(world, null), null);
});

void test('a late model cannot repaint the next choice or reopen a closed fitting', async (): Promise<void> => {
  const option = must(gearOptions(packed())[0], 'trial');
  const ready: ((shown: GearView) => void)[] = [];
  const signals: AbortSignal[] = [];
  const disposed: number[] = [];
  const view = (id: number): GearView => ({ draw: (): boolean => true, dispose: (): void => { disposed.push(id); } });
  const delivered: (GearView | null)[] = [];
  const session = gearSession((_trial: GearTrial, signal: AbortSignal): Promise<GearView> => {
    signals.push(signal);
    return new Promise<GearView>((resolve): void => { ready.push(resolve); });
  }, (shown: GearView | null): void => { delivered.push(shown); }, (reason: unknown): never => assert.fail(String(reason)));
  session.select(option);
  session.select(option);
  assert.equal(signals[0]?.aborted, true);
  const target = view(2);
  ready[1]?.(target);
  ready[0]?.(view(1));
  await Promise.resolve();
  assert.deepEqual(delivered, [target]);
  assert.deepEqual(disposed, [1]);
  session.select(option);
  session.close();
  ready[2]?.(view(3));
  await Promise.resolve();
  assert.deepEqual(delivered, [target]);
  assert.deepEqual(disposed, [1, 2, 3]);
});

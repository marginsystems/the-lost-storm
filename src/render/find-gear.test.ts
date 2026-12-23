import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { CharacterNeeds } from '../../sim/wear.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { worldIn } from '../../test/support.ts';
import { findGearListener, findNeeds } from './find-gear.ts';

const content: Content = loadContent();

function opening(): World {
  return createWorld(content, { seed: 2, save: null, opening: true });
}

void test('the first weapon of every hero is asked for before the hero walks to it, and nothing else is', (): void => {
  const needs: CharacterNeeds = findNeeds(opening());
  assert.deepEqual([...needs.attachments].toSorted(), ['rusted_blade', 'worn_crossbow']);
  assert.equal(needs.rigs.size + needs.wearables.size, 0);
});

void test('the weapons ahead load at once at the start and again when the place changes, not on every event', (): void => {
  const world: World = opening();
  const asked: number[] = [];
  const listen = findGearListener(
    world,
    (needs: CharacterNeeds): Promise<void> => {
      asked.push(needs.attachments.size);
      return Promise.resolve();
    },
    (): void => undefined,
  );
  assert.deepEqual(asked, [2]);
  listen([]);
  assert.equal(asked.length, 1);
  listen([{ type: 'zone_changed', from: 'hideout', to: world.zone.id }]);
  assert.equal(asked.length, 2);
});

void test('a place with nothing laid out asks for nothing', (): void => {
  let asked: number = 0;
  findGearListener(
    worldIn(content, 'hall_of_time', 1),
    (): Promise<void> => {
      asked += 1;
      return Promise.resolve();
    },
    (): void => undefined,
  );
  assert.equal(asked, 0);
});

void test('a failed load is told and does not stop the game', async (): Promise<void> => {
  const told: string[] = [];
  findGearListener(opening(), (): Promise<void> => Promise.reject(new Error('offline')), (message: string): void => void told.push(message));
  await new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
  assert.equal(told.length, 1);
});

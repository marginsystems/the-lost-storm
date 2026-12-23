import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import { gearFrame, wearKey, type CharacterNeeds } from '../../sim/wear.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { GroundItem, ItemInstance, World } from '../../sim/world/types.ts';
import { dropGearListener, groundNeeds } from './drop-gear.ts';

const GLOVES: string = 'tanner_gloves';

function lying(id: number, base: string): GroundItem {
  const item: ItemInstance = { uid: id, base, rarity: 'common', level: 1, affixes: [], ledger: null };
  return { id, pos: { x: 0, z: 0 }, from: { x: 0, z: 0 }, content: { kind: 'item', item }, find: null, age: 0, kept: false };
}

function coins(id: number): GroundItem {
  return { id, pos: { x: 0, z: 0 }, from: { x: 0, z: 0 }, content: { kind: 'gold', amount: 5 }, find: null, age: 0, kept: false };
}

void test('a dropped piece asks for the model the hero in play wears it as, and coins ask for nothing', (): void => {
  const content: Content = loadContent();
  for (const hero of content.player.heroes) {
    const needs: CharacterNeeds = groundNeeds(content, hero.id, [lying(1, GLOVES), coins(2)]);
    assert.deepEqual([...needs.wearables], [wearKey(gearFrame(content, heroRig(content, hero.id)), GLOVES)]);
    assert.equal(needs.attachments.size, 0);
    assert.equal(needs.rigs.size, 0);
  }
});

void test('a drop is asked for once, and again only after its load failed', async (): Promise<void> => {
  const world: World = createWorld(loadContent(), { seed: 7, save: null });
  world.ground.length = 0;
  const asked: CharacterNeeds[] = [];
  const warnings: string[] = [];
  let broken: boolean = true;
  const load = (needs: CharacterNeeds): Promise<void> => {
    asked.push(needs);
    return broken ? Promise.reject(new Error('offline')) : Promise.resolve();
  };
  const hear: ReturnType<typeof dropGearListener> = dropGearListener(world, load, (message: string): void => void warnings.push(message));
  assert.equal(asked.length, 0);
  hear([{ type: 'drop', ground: coins(1) }]);
  assert.equal(asked.length, 0);
  hear([{ type: 'drop', ground: lying(2, GLOVES) }]);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(asked.length, 1);
  assert.equal(warnings.length, 1);
  broken = false;
  hear([{ type: 'drop', ground: lying(3, GLOVES) }]);
  hear([{ type: 'drop', ground: lying(4, GLOVES) }]);
  assert.equal(asked.length, 2);
});

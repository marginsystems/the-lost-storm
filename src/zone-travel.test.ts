import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { Content } from '../sim/content/types.ts';
import type { PlayerState, World } from '../sim/world/types.ts';
import { worldIn } from '../test/support.ts';
import { loadCompany } from './zone-travel.ts';

const content: Content = loadContent();

void test('a hero whose gear fails to load does not stop the wait for the others', async (): Promise<void> => {
  const { player, zone }: World = worldIn(content, content.world.start, 1);
  const heroes: PlayerState[] = [player, { ...player, id: player.id + 1 }];
  const dressed: number[] = [];
  await loadCompany({
    world: { heroes, zone },
    async loadWorn(hero: PlayerState): Promise<void> {
      if (hero.id === player.id) throw new Error('no such model');
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      dressed.push(hero.id);
    },
  });
  assert.deepEqual(dressed, [player.id + 1]);
});

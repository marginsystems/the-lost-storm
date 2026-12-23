import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { Picture } from '../../sim/pictures.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { ItemPictures } from './item-pictures.ts';
import { createItemPictures } from './item-pictures.ts';

const content: Content = loadContent();
const STAFF: ItemInstance = { uid: 1, base: 'hexwood_staff', rarity: 'common', level: 1, affixes: [], ledger: null };

async function turn(waiting: (() => void)[], count: number): Promise<void> {
  if (count <= 0) return;
  for (const task of waiting.splice(0)) task();
  await new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
  await turn(waiting, count - 1);
}

void test('nothing is painted while the player is on the way in, not even what the hidden inventory already asks for', async (): Promise<void> => {
  const waiting: (() => void)[] = [];
  const painted: string[] = [];
  const state: { arriving: boolean } = { arriving: true };
  const pictures: ItemPictures = createItemPictures({
    content,
    studio: {
      paint: (_frame: string, asked: readonly Picture[]): Promise<ReadonlyMap<string, string>> => {
        painted.push(...asked.map((picture: Picture): string => picture.key));
        return Promise.resolve(new Map<string, string>(asked.map((picture: Picture): [string, string] => [picture.key, picture.key])));
      },
    },
    load: (): Promise<void> => Promise.resolve(),
    rig: (): string => 'hero_man',
    schedule: (task: () => void): void => void waiting.push(task),
    busy: (): boolean => false,
    arriving: (): boolean => state.arriving,
    painted: (): void => undefined,
    failed: (error: unknown): void => assert.fail(String(error)),
  });
  assert.equal(pictures.image(STAFF), null);
  await turn(waiting, 20);
  assert.deepEqual(painted, []);
  state.arriving = false;
  await turn(waiting, 3);
  assert.deepEqual(painted, ['field_hex_staff']);
});

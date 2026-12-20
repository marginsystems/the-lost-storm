import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';
import type { Picture } from './pictures.ts';
import { dropPictures, pictureKey, pictureSource } from './pictures.ts';

const content: Content = loadContent();

void test('the drop pictures hold the picture of every item that can drop, each once', (): void => {
  const keys: string[] = dropPictures(content).map((picture: Picture): string => picture.key);
  assert.equal(new Set<string>(keys).size, keys.length);
  for (const base of content.itemBases.values()) {
    const key: string | null = pictureKey(pictureSource(base));
    if (base.dropWeight > 0 && key !== null) assert.ok(keys.includes(key), base.id);
  }
});

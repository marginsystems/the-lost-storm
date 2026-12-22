import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../../test/support.ts';
import type { ShownArt, SkillPictures } from './index.ts';
import { artPicture, createSkillPictures } from './index.ts';

const IDS: readonly string[] = ['cleave', 'storm_bolt'];

function image(id: string): ShownArt {
  let src: string = must(artPicture(id), id);
  return {
    getAttribute: (): string => src,
    setAttribute: (_name: string, value: string): void => {
      src = value;
    },
  };
}

void test('icons already on screen, and those drawn later, change to the baked picture of the same skill', async (): Promise<void> => {
  const shown: readonly ShownArt[] = [image('storm_bolt'), image('cleave'), image('storm_bolt')];
  let count: number = 0;
  const pictures: SkillPictures = createSkillPictures(
    IDS,
    (): Promise<string> => {
      count += 1;
      return Promise.resolve(`blob:${count}`);
    },
    (): readonly ShownArt[] => shown,
  );
  assert.equal(pictures.picture('cleave'), artPicture('cleave'));
  await Promise.all([pictures.bake(), pictures.bake()]);
  assert.equal(count, IDS.length);
  assert.deepEqual(shown.map((art: ShownArt): string | null => art.getAttribute('src')), ['blob:2', 'blob:1', 'blob:2']);
  assert.equal(pictures.picture('storm_bolt'), 'blob:2');
});

void test('a browser that cannot bake keeps the painted icons', async (): Promise<void> => {
  const shown: ShownArt = image('cleave');
  const pictures: SkillPictures = createSkillPictures(IDS, (): Promise<null> => Promise.resolve(null), (): readonly ShownArt[] => [shown]);
  await pictures.bake();
  assert.equal(shown.getAttribute('src'), artPicture('cleave'));
  assert.equal(pictures.picture('cleave'), artPicture('cleave'));
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import { dropPictures } from '../../sim/pictures.ts';
import type { Picture } from '../../sim/pictures.ts';
import type { FramedPicture } from './item-pictures.ts';
import { pictureCacheKey } from './item-pictures.ts';
import { dropsToLearn } from './picture-shaders.ts';

const content: Content = loadContent();
const man: string = heroRig(content, 'man');
const mage: string = heroRig(content, 'woman');

function keyOf(wanted: FramedPicture): string {
  return pictureCacheKey(wanted.frame, wanted.picture);
}

void test('a hero learns every picture a drop can have, each once, on the body it is cut for', (): void => {
  for (const [rig, frame] of [[man, 'man'], [mage, 'mage']] as const) {
    const wanted: readonly FramedPicture[] = dropsToLearn(content, [rig]);
    assert.deepEqual(wanted.map((entry: FramedPicture): string => entry.picture.key), dropPictures(content, rig).map((picture: Picture): string => picture.key));
    assert.ok(wanted.some((entry: FramedPicture): boolean => entry.picture.source.kind === 'worn' && entry.frame === frame));
  }
});

void test('a second hero adds only garments, because a weapon looks the same for both', (): void => {
  const alone: readonly FramedPicture[] = dropsToLearn(content, [man]);
  const both: readonly FramedPicture[] = dropsToLearn(content, [man, mage, man]);
  assert.equal(new Set<string>(both.map(keyOf)).size, both.length);
  assert.deepEqual(both.slice(0, alone.length), alone);
  const added: readonly FramedPicture[] = both.slice(alone.length);
  assert.ok(added.length > 0);
  assert.ok(added.every((entry: FramedPicture): boolean => entry.picture.source.kind === 'worn'));
});

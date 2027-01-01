import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Texture, Vector4 } from 'three';
import type { LaidPicture, ShoreLevels } from './shore-levels.ts';
import { createShoreLevels, levelAtOneMetre, pictureWidth } from './shore-levels.ts';

function picture(width: number | null, metres: number): LaidPicture {
  const texture: Texture = new Texture();
  if (width !== null) texture.image = { width, height: width };
  return { texture, metres };
}

void test('the size of a picture is read once it has arrived, and is nothing before that', (): void => {
  assert.equal(pictureWidth(null), 0);
  assert.equal(pictureWidth(new Texture()), 0);
  assert.equal(pictureWidth(picture(512, 1).texture), 512);
});

void test('a picture is read whole where a metre of it covers as many pixels as it holds', (): void => {
  const level: number = levelAtOneMetre(1024, 2);
  assert.equal(level + Math.log2(2 / 1024), 0);
  assert.equal(levelAtOneMetre(1024, 2) - levelAtOneMetre(512, 2), 1);
  assert.equal(levelAtOneMetre(0, 2), 0);
});

void test('each ground keeps its own place, and a picture that arrives late or is swapped for a smaller one is followed', (): void => {
  const late: LaidPicture = picture(null, 2);
  const levels: ShoreLevels = createShoreLevels([picture(1024, 2), late, picture(512, 4), { texture: null, metres: 1 }], [late, late, late, late]);
  levels.refresh();
  assert.deepEqual(levels.colour.value, new Vector4(9, 0, 7, 0));
  if (late.texture !== null) late.texture.image = { width: 1024, height: 1024 };
  levels.refresh();
  assert.deepEqual(levels.colour.value, new Vector4(9, 9, 7, 0));
  assert.deepEqual(levels.bump.value, new Vector4(9, 9, 9, 9));
  if (late.texture !== null) late.texture.image = { width: 512, height: 512 };
  levels.refresh();
  assert.deepEqual(levels.bump.value, new Vector4(8, 8, 8, 8));
});

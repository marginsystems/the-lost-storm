import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBitmapTextures, type BitmapTextures } from './bitmap-texture.ts';
import type { Texture } from 'three';
import { createSharedImages, type SharedImage } from './shared-images.ts';

void test('leaving a zone while a bitmap decodes closes the late image without publishing it', async (): Promise<void> => {
  const closed: object[] = [];
  const bitmap: object = {};
  let arrivals: number = 0;
  const textures: BitmapTextures = createBitmapTextures<object>({
    flipsRows: (): Promise<boolean> => Promise.resolve(true),
    fetch: (): Promise<Blob> => Promise.resolve(new Blob()),
    decode: (): Promise<object> => {
      first.texture.dispose();
      last.texture.dispose();
      return Promise.resolve(bitmap);
    },
    close: (image: object): void => void closed.push(image),
  }, (): never => assert.fail('abandoned image retried'));
  const images = createSharedImages((url: string, loaded: (texture: Texture) => void, failed: () => void): Texture => textures.load(url, loaded, failed), (): void => { arrivals += 1; });
  const first: SharedImage = images.use('ground');
  const last: SharedImage = images.use('ground');
  await Promise.all([first.done, last.done]);
  assert.deepEqual(closed, [bitmap]);
  assert.equal(arrivals, 0);
  assert.equal(images.held(), 0);
});

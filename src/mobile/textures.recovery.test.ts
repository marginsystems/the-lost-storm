import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ImageHolder } from './textures.ts';
import { shrinkTexture } from './textures.ts';

void test('downsized iPhone maps keep pixel data independent of the canvas and fall back if readback fails', (): void => {
  class ImageElement {
    readonly width: number = 1024;
    readonly height: number = 512;
  }
  const pixels = { width: 256, height: 128, data: new Uint8ClampedArray(256 * 128 * 4) };
  let readable: boolean = true;
  const context = {
    drawImage: (): void => {},
    getImageData: (x: number, y: number, width: number, height: number): typeof pixels => {
      assert.deepEqual([x, y, width, height], [0, 0, pixels.width, pixels.height]);
      if (!readable) throw new Error('Unavailable');
      return pixels;
    },
  };
  const canvas = { width: 0, height: 0, getContext: (): typeof context => context };
  const replacements = { HTMLImageElement: ImageElement, document: { createElement: (): typeof canvas => canvas }, navigator: { userAgent: 'iPhone', maxTouchPoints: 5 } };
  const previous = Object.keys(replacements).map((key: string) => ({ key, descriptor: Object.getOwnPropertyDescriptor(globalThis, key) }));
  try {
    for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { value, configurable: true });
    const texture: ImageHolder = { image: new ImageElement(), needsUpdate: false };
    assert.equal(shrinkTexture(texture, 256), true);
    assert.equal(texture.image, pixels);
    assert.deepEqual([canvas.width, canvas.height], [0, 0]);
    assert.equal(texture.needsUpdate, true);
    assert.equal(shrinkTexture(texture, 256), false);
    readable = false;
    const fallback: ImageHolder = { image: new ImageElement(), needsUpdate: false };
    assert.equal(shrinkTexture(fallback, 256), true);
    assert.equal(fallback.image, canvas);
    assert.deepEqual([canvas.width, canvas.height], [256, 128]);
  } finally {
    for (const { key, descriptor } of previous) {
      if (descriptor === undefined) Reflect.deleteProperty(globalThis, key);
      else Object.defineProperty(globalThis, key, descriptor);
    }
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ImageBitmapLoader, TextureLoader } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createModelLoader } from './model-loader.ts';

void test('the model parser keeps manager and request settings when using image elements on modern Safari', async (): Promise<void> => {
  const browser = { userAgent: 'Mozilla/5.0 (iPhone) Version/18.0 Mobile Safari/604.1', maxTouchPoints: 5 };
  const replacements = { navigator: browser, createImageBitmap: (): void => assert.fail('no images in model') };
  const previous = Object.keys(replacements).map((key: string) => ({ key, descriptor: Object.getOwnPropertyDescriptor(globalThis, key) }));
  try {
    for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { value, configurable: true });
    const loader: GLTFLoader = createModelLoader().setCrossOrigin('use-credentials').setRequestHeader({ Accept: 'image/webp' });
    const model: string = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{}] });
    const { parser } = await loader.parseAsync(model, '');
    assert.ok(parser.textureLoader instanceof TextureLoader);
    assert.equal(parser.textureLoader.manager, loader.manager);
    assert.equal(parser.textureLoader.crossOrigin, 'use-credentials');
    assert.deepEqual(parser.textureLoader.requestHeader, loader.requestHeader);
    browser.userAgent = 'Mozilla/5.0 (Linux; Android 15) Chrome/134.0';
    const other = await loader.parseAsync(model, '');
    assert.ok(other.parser.textureLoader instanceof ImageBitmapLoader);
  } finally {
    for (const { key, descriptor } of previous) {
      if (descriptor === undefined) Reflect.deleteProperty(globalThis, key);
      else Object.defineProperty(globalThis, key, descriptor);
    }
  }
});

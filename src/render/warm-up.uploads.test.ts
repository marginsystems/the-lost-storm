import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Texture } from 'three';
import type { FramePacer } from './paced-work.ts';
import { textureBytes, uploadPaced } from './warm-up.ts';

const SIDE = 1024;

function pictures(count: number): Texture[] {
  return Array.from({ length: count }, (): Texture => {
    const texture: Texture = new Texture({ width: SIDE, height: SIDE });
    texture.needsUpdate = true;
    return texture;
  });
}

async function framesOf(textures: readonly Texture[], bytesPerFrame?: number): Promise<number[]> {
  let frame: number = 0;
  const pacer: FramePacer = {
    now: (): number => 0,
    next: (): Promise<void> => {
      frame += 1;
      return Promise.resolve();
    },
  };
  const frames: number[] = [];
  await uploadPaced({ strips: (): null => null, initTexture: (): void => void frames.push(frame) }, textures, new WeakMap<Texture, number>(), pacer, bytesPerFrame);
  return frames;
}

void test('uploads share a frame up to the usual limit, and a caller may ask for a smaller one', async (): Promise<void> => {
  const textures: Texture[] = pictures(4);
  const first: Texture | undefined = textures[0];
  if (first === undefined) throw new Error('no texture');
  assert.deepEqual(await framesOf(textures), [0, 0, 1, 1]);
  assert.deepEqual(await framesOf(textures, textureBytes(first)), [0, 1, 2, 3]);
});

void test('a texture larger than the limit is still uploaded, in a frame of its own', async (): Promise<void> => {
  assert.deepEqual(await framesOf(pictures(3), 1), [0, 1, 2]);
});

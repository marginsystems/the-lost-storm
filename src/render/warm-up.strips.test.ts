import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Texture } from 'three';
import type { TextureStrips } from '../three-kit/strip-upload.ts';
import type { FramePacer } from './paced-work.ts';
import type { TextureUploader } from './warm-up.ts';
import { uploadPaced } from './warm-up.ts';

interface CountingPacer extends FramePacer {
  frame(): number;
}

function countingPacer(): CountingPacer {
  let frame: number = 0;
  return {
    frame: (): number => frame,
    now: (): number => 0,
    next: (): Promise<void> => {
      frame += 1;
      return Promise.resolve();
    },
  };
}

function sizedTexture(name: string, width: number, height: number): Texture {
  const texture: Texture = new Texture();
  texture.name = name;
  texture.image = { width, height };
  texture.needsUpdate = true;
  return texture;
}

void test('a striped texture writes one strip a frame after the textures that upload whole, and is marked uploaded once started', async (): Promise<void> => {
  const pacer: CountingPacer = countingPacer();
  const log: string[] = [];
  const big: Texture = sizedTexture('big', 2048, 2048);
  const small: Texture = sizedTexture('small', 64, 64);
  const stripsOf = (texture: Texture): TextureStrips => {
    let left: number = 3;
    const strips: TextureStrips = {
      next(): boolean {
        left -= 1;
        log.push(`${texture.name} strip @${pacer.frame()}`);
        return left === 0;
      },
      finish(): void {
        let done: boolean = false;
        while (!done) done = strips.next();
      },
    };
    return strips;
  };
  const uploader: TextureUploader = {
    initTexture(texture: Texture): void {
      log.push(`${texture.name} whole @${pacer.frame()}`);
    },
    strips(texture: Texture): TextureStrips | null {
      return texture === big ? stripsOf(texture) : null;
    },
  };
  const uploaded: WeakMap<Texture, number> = new WeakMap<Texture, number>();
  await uploadPaced(uploader, [big, small], uploaded, pacer);
  assert.deepEqual(
    log.map((line: string): string => line.split(' @')[0] ?? line),
    ['small whole', 'big strip', 'big strip', 'big strip'],
  );
  const frames: readonly number[] = log.map((line: string): number => Number(line.split('@')[1]));
  const steps: readonly number[] = frames.slice(1).map((frame: number, index: number): number => frame - (frames[index] ?? 0));
  assert.deepEqual(steps.slice(1), [1, 1]);
  assert.ok((steps[0] ?? 0) >= 1);
  assert.equal(uploaded.get(big), big.version);
  await uploadPaced(uploader, [big, small], uploaded, pacer);
  assert.equal(log.length, 4);
});

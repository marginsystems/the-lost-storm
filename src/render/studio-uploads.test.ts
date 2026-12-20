import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Texture } from 'three';
import type { GpuQueue } from './gpu-fence.ts';
import type { FramePacer } from './paced-work.ts';
import { STUDIO_UPLOADS, studioPacer } from './studio-uploads.ts';
import { uploadPaced } from './warm-up.ts';

const SIDE = 1024;
const GPU_FRAMES = 3;

void test('a batch is sent only once the GPU has finished the one before it', async (): Promise<void> => {
  let frame: number = 0;
  const pacer: FramePacer = {
    now: (): number => frame,
    next: (): Promise<void> => {
      frame += 1;
      return Promise.resolve();
    },
  };
  const due: number[] = [];
  const queue: GpuQueue = {
    mark: (): number => due.push(frame + GPU_FRAMES),
    finished: (ticket: number): boolean => frame >= (due[ticket - 1] ?? 0),
    waiting: (): number => due.filter((at: number): boolean => frame < at).length,
  };
  const textures: Texture[] = Array.from({ length: 3 }, (): Texture => {
    const texture: Texture = new Texture({ width: SIDE, height: SIDE });
    texture.needsUpdate = true;
    return texture;
  });
  const sent: number[] = [];
  await uploadPaced({ strips: (): null => null, initTexture: (): void => void sent.push(frame) }, textures, new WeakMap<Texture, number>(), studioPacer(pacer, queue), STUDIO_UPLOADS.bytesPerFrame);
  assert.deepEqual(sent, [0, GPU_FRAMES, GPU_FRAMES * 2]);
});

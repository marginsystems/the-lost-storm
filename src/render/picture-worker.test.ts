import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BitmapPixels, PictureReply } from './picture-worker.ts';
import { answerPicture, attachPictureWorker } from './picture-worker.ts';
import { straightRows } from './pixel-readback.ts';
import { encodePng } from './png.ts';

interface CountedBitmap extends ImageBitmap {
  readonly closed: () => number;
}

function bitmap(): CountedBitmap {
  let closed: number = 0;
  return {
    width: 1,
    height: 2,
    close: (): void => {
      closed += 1;
    },
    closed: (): number => closed,
  };
}

function never(): BitmapPixels {
  return assert.fail('nothing to read');
}

const TOP_FIRST: Uint8Array = Uint8Array.from([64, 32, 0, 128, 10, 20, 30, 255]);
const BOTTOM_FIRST: Uint8Array = Uint8Array.from([10, 20, 30, 255, 64, 32, 0, 128]);

void test('a bitmap comes back as the same picture file the main thread would have written', async (): Promise<void> => {
  const held: CountedBitmap = bitmap();
  const reply: PictureReply | null = await answerPicture({ id: 7, bitmap: held }, (): BitmapPixels => ({ pixels: TOP_FIRST, width: 1, height: 2 }));
  assert.ok(reply !== null && reply.ok);
  assert.equal(reply.id, 7);
  const here: Blob = await encodePng(straightRows(BOTTOM_FIRST, 1, 2), 1, 2);
  assert.deepEqual(new Uint8Array(await reply.png.arrayBuffer()), new Uint8Array(await here.arrayBuffer()));
  assert.equal(held.closed(), 1);
});

void test('a bitmap that cannot be read is reported and let go', async (): Promise<void> => {
  const held: CountedBitmap = bitmap();
  const reply: PictureReply | null = await answerPicture({ id: 3, bitmap: held }, (): BitmapPixels => {
    throw new Error('no WebGL2');
  });
  assert.deepEqual(reply, { id: 3, ok: false, error: 'Error: no WebGL2' });
  assert.equal(held.closed(), 1);
});

void test('anything but a picture request is ignored', async (): Promise<void> => {
  const payloads: readonly unknown[] = [null, 'hello', { id: 1 }, { id: 'one', bitmap: bitmap() }, { id: 1, bitmap: null }];
  const replies: readonly (PictureReply | null)[] = await Promise.all(payloads.map((payload: unknown): Promise<PictureReply | null> => answerPicture(payload, never)));
  assert.deepEqual(replies, payloads.map((): null => null));
});

void test('the worker listens only inside a worker', (): void => {
  const heard: string[] = [];
  const scope = { postMessage: (): void => undefined, addEventListener: (type: string): void => void heard.push(type) };
  assert.equal(attachPictureWorker({ ...scope, document: {} }), false);
  assert.equal(attachPictureWorker({}), false);
  assert.equal(attachPictureWorker(scope), true);
  assert.deepEqual(heard, ['message']);
});

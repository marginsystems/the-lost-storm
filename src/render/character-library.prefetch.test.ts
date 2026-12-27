import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drainPrefetch } from './character-library.ts';

void test('prefetch consumes the entire file without building another full buffer in memory', async (): Promise<void> => {
  let chunks: number = 0;
  const answer: Response = new Response(new ReadableStream<Uint8Array>({
    pull(controller: ReadableStreamDefaultController<Uint8Array>): void {
      controller.enqueue(new Uint8Array([chunks]));
      chunks += 1;
      if (chunks === 4) controller.close();
    },
  }));
  answer.arrayBuffer = (): Promise<ArrayBuffer> => Promise.reject(new Error('prefetch copied the file'));
  await drainPrefetch(answer);
  assert.equal(chunks, 4);
  assert.equal(answer.bodyUsed, true);
  assert.equal(answer.body?.locked, false);
});

void test('a failed prefetch lets go of the response and leaves the file eligible for retry', async (): Promise<void> => {
  let cancelled: boolean = false;
  const answer: Response = new Response(new ReadableStream<Uint8Array>({
    cancel(): void {
      cancelled = true;
    },
  }), { status: 503 });
  await assert.rejects(drainPrefetch(answer), /503/);
  assert.ok(cancelled);
});

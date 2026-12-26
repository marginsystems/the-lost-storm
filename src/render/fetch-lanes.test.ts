import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FetchLanes } from './fetch-lanes.ts';
import { createFetchLanes } from './fetch-lanes.ts';

interface Pending {
  readonly started: string[];
  start(key: string): () => Promise<string>;
  finish(key: string): void;
  fail(key: string): void;
}

function pending(): Pending {
  const started: string[] = [];
  const settles: Map<string, { readonly resolve: (value: string) => void; readonly reject: (reason: Error) => void }> = new Map();
  return {
    started,
    start: (key: string): (() => Promise<string>) => (): Promise<string> =>
      new Promise<string>((resolve: (value: string) => void, reject: (reason: Error) => void): void => {
        started.push(key);
        settles.set(key, { resolve, reject });
      }),
    finish: (key: string): void => settles.get(key)?.resolve(key),
    fail: (key: string): void => settles.get(key)?.reject(new Error(key)),
  };
}

async function settled(depth: number = 10): Promise<void> {
  if (depth === 0) return;
  await Promise.resolve();
  await settled(depth - 1);
}

void test('a foreground fetch starts at once, whatever else is running', async (): Promise<void> => {
  const lanes: FetchLanes = createFetchLanes(1);
  const work: Pending = pending();
  void lanes.run('background', 'b', work.start('b'));
  void lanes.run('foreground', 'f1', work.start('f1'));
  void lanes.run('foreground', 'f2', work.start('f2'));
  await settled();
  assert.deepEqual(work.started, ['b', 'f1', 'f2']);
});

void test('background fetches wait while any foreground fetch is in flight and start when the last one settles', async (): Promise<void> => {
  const lanes: FetchLanes = createFetchLanes(4);
  const work: Pending = pending();
  void lanes.run('foreground', 'f1', work.start('f1'));
  void lanes.run('foreground', 'f2', work.start('f2'));
  void lanes.run('background', 'b1', work.start('b1'));
  await settled();
  assert.deepEqual(work.started, ['f1', 'f2']);
  work.finish('f1');
  await settled();
  assert.deepEqual(work.started, ['f1', 'f2']);
  work.fail('f2');
  await settled();
  assert.deepEqual(work.started, ['f1', 'f2', 'b1']);
});

void test('no more background fetches run at once than the limit, in the order they were asked for', async (): Promise<void> => {
  const lanes: FetchLanes = createFetchLanes(2);
  const work: Pending = pending();
  const done: Promise<string>[] = ['b1', 'b2', 'b3', 'b4'].map((key: string): Promise<string> => lanes.run('background', key, work.start(key)));
  await settled();
  assert.deepEqual(work.started, ['b1', 'b2']);
  assert.deepEqual(lanes.busy(), { foreground: 0, background: 2, queued: 2 });
  work.fail('b2');
  await settled();
  assert.deepEqual(work.started, ['b1', 'b2', 'b3']);
  work.finish('b1');
  work.finish('b3');
  await settled();
  work.finish('b4');
  const results: PromiseSettledResult<string>[] = await Promise.allSettled(done);
  assert.deepEqual(results.map((result: PromiseSettledResult<string>): string => result.status), ['fulfilled', 'rejected', 'fulfilled', 'fulfilled']);
  assert.deepEqual(lanes.busy(), { foreground: 0, background: 0, queued: 0 });
});

void test('a queued background fetch that the foreground asks for starts at once and counts as foreground', async (): Promise<void> => {
  const lanes: FetchLanes = createFetchLanes(1);
  const work: Pending = pending();
  void lanes.run('background', 'b1', work.start('b1'));
  const wanted: Promise<string> = lanes.run('background', 'b2', work.start('b2'));
  void lanes.run('background', 'b3', work.start('b3'));
  await settled();
  assert.deepEqual(work.started, ['b1']);
  lanes.promote('b2');
  lanes.promote('missing');
  await settled();
  assert.deepEqual(work.started, ['b1', 'b2']);
  assert.deepEqual(lanes.busy(), { foreground: 1, background: 1, queued: 1 });
  work.finish('b1');
  await settled();
  assert.deepEqual(work.started, ['b1', 'b2']);
  work.finish('b2');
  assert.equal(await wanted, 'b2');
  await settled();
  assert.deepEqual(work.started, ['b1', 'b2', 'b3']);
});

void test('a file queued twice, once to keep it and once to read it, starts both when the foreground asks for it', async (): Promise<void> => {
  const lanes: FetchLanes = createFetchLanes(1);
  const work: Pending = pending();
  void lanes.run('background', 'b1', work.start('b1'));
  void lanes.run('background', 'hall', work.start('kept hall'));
  void lanes.run('background', 'b2', work.start('b2'));
  void lanes.run('background', 'hall', work.start('hall'));
  await settled();
  lanes.promote('hall');
  await settled();
  assert.deepEqual(work.started, ['b1', 'kept hall', 'hall']);
  assert.deepEqual(lanes.busy(), { foreground: 2, background: 1, queued: 1 });
});

void test('a start that throws rejects its fetch and frees its place', async (): Promise<void> => {
  const lanes: FetchLanes = createFetchLanes(1);
  const work: Pending = pending();
  const broken: Promise<string> = lanes.run('background', 'x', (): Promise<string> => {
    throw new Error('broken');
  });
  void lanes.run('background', 'b', work.start('b'));
  await assert.rejects(broken, /broken/);
  await settled();
  assert.deepEqual(work.started, ['b']);
});

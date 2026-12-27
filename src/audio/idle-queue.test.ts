import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IdleQueue } from './idle-queue.ts';
import { createCachedIdleQueue, createIdleQueue } from './idle-queue.ts';
import { type BufferCache, createBufferCache } from './cache.ts';

interface Slices {
  readonly schedule: (work: () => void) => void;
  run(): boolean;
}

function slices(): Slices {
  const waiting: (() => void)[] = [];
  return {
    schedule(work: () => void): void {
      waiting.push(work);
    },
    run(): boolean {
      const next: (() => void) | undefined = waiting.shift();
      if (next === undefined) return false;
      next();
      return true;
    },
  };
}

void test('each idle slice does one item, and nothing runs before the first slice', (): void => {
  const idle: Slices = slices();
  const done: Set<string> = new Set<string>();
  const order: string[] = [];
  const queue: IdleQueue<string> = createIdleQueue<string>((item: string): void => {
    order.push(item);
    done.add(item);
  }, (item: string): boolean => done.has(item), idle.schedule);
  queue.add('a');
  queue.add('b');
  queue.add('c');
  assert.deepEqual(order, []);
  assert.equal(idle.run(), true);
  assert.deepEqual(order, ['a']);
  assert.equal(idle.run(), true);
  assert.deepEqual(order, ['a', 'b']);
  assert.equal(idle.run(), true);
  assert.deepEqual(order, ['a', 'b', 'c']);
  assert.equal(idle.run(), false);
  assert.equal(queue.pending(), 0);
});

void test('a failed measurement leaves pending and future work schedulable', (): void => {
  const idle: Slices = slices();
  const order: string[] = [];
  const queue: IdleQueue<string> = createIdleQueue<string>((item: string): void => {
    if (item === 'bad') throw new Error('unreadable');
    order.push(item);
  }, (): boolean => false, idle.schedule);
  queue.add('bad');
  queue.add('next');
  assert.throws((): boolean => idle.run(), /unreadable/);
  assert.equal(idle.run(), true);
  queue.add('bad');
  assert.throws((): boolean => idle.run(), /unreadable/);
  queue.add('later');
  assert.equal(idle.run(), true);
  assert.equal(idle.run(), false);
  assert.deepEqual(order, ['next', 'later']);
});

void test('an item already done, queued twice, or done before its slice comes is never worked again', (): void => {
  const idle: Slices = slices();
  const done: Set<string> = new Set<string>(['old']);
  const order: string[] = [];
  const queue: IdleQueue<string> = createIdleQueue<string>((item: string): void => {
    order.push(item);
    done.add(item);
  }, (item: string): boolean => done.has(item), idle.schedule);
  queue.add('old');
  queue.add('x');
  queue.add('x');
  queue.add('y');
  done.add('y');
  while (idle.run()) continue;
  assert.deepEqual(order, ['x']);
  queue.add('z');
  while (idle.run()) continue;
  assert.deepEqual(order, ['x', 'z']);
});

void test('voice measurement skips evicted buffers in the same idle slice and does not mark a clip as recently played', (): void => {
  const idle: Slices = slices();
  const cache: BufferCache<number> = createBufferCache<number>(2, (): number => 1);
  const measured: number[] = [];
  const queue: IdleQueue<string> = createCachedIdleQueue<number>(cache, (id: number): void => {
    measured.push(id);
  }, (id: number): boolean => measured.includes(id), idle.schedule);
  cache.set('gone', 1);
  queue.add('gone');
  cache.set('first', 2);
  queue.add('first');
  cache.set('second', 3);
  queue.add('second');
  assert.equal(idle.run(), true);
  assert.deepEqual(measured, [2]);
  cache.set('third', 4);
  assert.equal(cache.has('first'), false);
  assert.equal(idle.run(), true);
  assert.deepEqual(measured, [2, 3]);
  assert.equal(idle.run(), false);
});

void test('a voice reloaded before an idle slice measures only the replacement and skips clips measured during playback', (): void => {
  const idle: Slices = slices();
  const cache: BufferCache<number> = createBufferCache<number>(2, (): number => 1);
  const measured: number[] = [];
  const queue: IdleQueue<string> = createCachedIdleQueue<number>(cache, (id: number): void => {
    measured.push(id);
  }, (id: number): boolean => measured.includes(id), idle.schedule);
  cache.set('line', 1);
  queue.add('line');
  cache.set('line', 2);
  queue.add('line');
  cache.set('played', 3);
  queue.add('played');
  measured.push(3);
  assert.equal(queue.pending(), 2);
  assert.equal(idle.run(), true);
  assert.equal(idle.run(), true);
  assert.deepEqual(measured, [3, 2]);
  assert.equal(idle.run(), false);
});

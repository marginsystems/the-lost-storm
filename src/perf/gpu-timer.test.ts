import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GpuTimer, TimerContext } from './gpu-timer.ts';
import { createGpuTimer, GPU_TIMER } from './gpu-timer.ts';

const ELAPSED: number = 0x88bf;
const DISJOINT: number = 0x8fbb;

interface Card {
  readonly context: TimerContext;
  readonly log: string[];
  ready: boolean;
  disjoint: boolean;
  lost: boolean;
  spentMs: number;
}

function card(supported: boolean = true): Card {
  const log: string[] = [];
  const state: Card = {
    log,
    ready: false,
    disjoint: false,
    lost: false,
    spentMs: 12.5,
    context: {
      QUERY_RESULT: 1,
      QUERY_RESULT_AVAILABLE: 2,
      isContextLost: (): boolean => state.lost,
      getExtension: (name: string): unknown => {
        log.push(`extension ${name}`);
        return supported ? { TIME_ELAPSED_EXT: ELAPSED, GPU_DISJOINT_EXT: DISJOINT } : null;
      },
      getParameter: (name: number): unknown => (name === DISJOINT ? state.disjoint : null),
      createQuery: (): WebGLQuery => ({}),
      deleteQuery: (): void => void log.push('delete'),
      beginQuery: (target: number): void => void log.push(`begin ${target}`),
      endQuery: (target: number): void => void log.push(`end ${target}`),
      getQueryParameter: (_query: WebGLQuery, name: number): unknown => (name === 2 ? state.ready : state.spentMs * GPU_TIMER.nanosecondsInMs),
    },
  };
  return state;
}

void test('a timed frame is read once the card has finished it, and only once', (): void => {
  const gpu: Card = card();
  const timer: GpuTimer = createGpuTimer(gpu.context);
  timer.begin();
  timer.end();
  assert.equal(timer.take(), null, 'the card is still drawing');
  gpu.ready = true;
  assert.equal(timer.take(), 12.5);
  assert.equal(timer.take(), null);
  assert.deepEqual(gpu.log, [`extension ${GPU_TIMER.extension}`, `begin ${ELAPSED}`, `end ${ELAPSED}`, 'delete']);
});

void test('a second frame is not timed while the first is still being drawn', (): void => {
  const gpu: Card = card();
  const timer: GpuTimer = createGpuTimer(gpu.context);
  timer.begin();
  timer.end();
  timer.begin();
  timer.end();
  assert.equal(gpu.log.filter((line: string): boolean => line.startsWith('begin')).length, 1);
  gpu.ready = true;
  timer.take();
  timer.begin();
  timer.end();
  assert.equal(gpu.log.filter((line: string): boolean => line.startsWith('begin')).length, 2);
});

void test('a time the card calls unreliable is thrown away', (): void => {
  const gpu: Card = card();
  const timer: GpuTimer = createGpuTimer(gpu.context);
  timer.begin();
  timer.end();
  gpu.ready = true;
  gpu.disjoint = true;
  assert.equal(timer.take(), null);
  assert.equal(gpu.log.at(-1), 'delete');
});

void test('a browser that cannot time the card is asked once and left alone', (): void => {
  const gpu: Card = card(false);
  const timer: GpuTimer = createGpuTimer(gpu.context);
  timer.begin();
  timer.end();
  timer.begin();
  assert.equal(timer.take(), null);
  assert.deepEqual(gpu.log, [`extension ${GPU_TIMER.extension}`]);
  createGpuTimer(null).begin();
  assert.equal(createGpuTimer(null).take(), null);
});

void test('a lost card drops the open time and is not asked for another', (): void => {
  const gpu: Card = card();
  const timer: GpuTimer = createGpuTimer(gpu.context);
  timer.begin();
  timer.end();
  gpu.lost = true;
  gpu.ready = true;
  assert.equal(timer.take(), null);
  timer.begin();
  timer.end();
  assert.equal(gpu.log.filter((line: string): boolean => line.startsWith('begin')).length, 1);
});

void test('a frame that failed before its end is thrown away instead of running into the next one', (): void => {
  const gpu: Card = card();
  const timer: GpuTimer = createGpuTimer(gpu.context);
  timer.begin();
  timer.begin();
  timer.end();
  gpu.ready = true;
  assert.equal(timer.take(), 12.5);
  assert.deepEqual(gpu.log.slice(1), [`begin ${ELAPSED}`, `end ${ELAPSED}`, 'delete', `begin ${ELAPSED}`, `end ${ELAPSED}`, 'delete']);
});

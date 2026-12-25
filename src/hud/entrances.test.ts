import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEntrances, enter, type Entering, type Entrances, type EntranceWrite } from './entrances.ts';

interface Bench {
  readonly entrances: Entrances;
  readonly frames: (() => void)[];
  readonly done: string[];
}

function bench(): Bench {
  const frames: (() => void)[] = [];
  return { entrances: createEntrances({ request: (callback: () => void): void => void frames.push(callback) }), frames, done: [] };
}

function node(done: string[], name: string, ...classes: readonly string[]): Entering {
  const held: Set<string> = new Set<string>(classes);
  return {
    getBoundingClientRect: (): number => done.push(`read ${name}`),
    classList: {
      contains: (one: string): boolean => held.has(one),
      add: (...added: string[]): void => {
        for (const one of added) held.add(one);
        done.push(`write ${name}`);
      },
    },
  };
}

void test('everything that arrives in one frame is read first and written after, so the page is laid out once', (): void => {
  const { entrances, frames, done } = bench();
  enter(node(done, 'quest'), entrances);
  entrances.add((): EntranceWrite => {
    done.push('read fold');
    return (): void => void done.push('write fold');
  });
  enter(node(done, 'level'), entrances);
  assert.deepEqual(done, []);
  assert.equal(frames.length, 1);
  entrances.settle();
  assert.deepEqual(done, ['read quest', 'read fold', 'read level', 'write quest', 'write fold', 'write level']);
});

void test('the frame it asked for finds nothing left once the game has settled the arrivals itself', (): void => {
  const { entrances, frames, done } = bench();
  enter(node(done, 'quest'), entrances);
  entrances.settle();
  frames[0]?.();
  assert.deepEqual(done, ['read quest', 'write quest']);
  enter(node(done, 'level'), entrances);
  assert.equal(frames.length, 2);
  frames[1]?.();
  assert.deepEqual(done.slice(2), ['read level', 'write level']);
});

void test('a frame that was asked for an earlier piece leaves a later one to its own frame', (): void => {
  const { entrances, frames, done } = bench();
  enter(node(done, 'quest'), entrances);
  entrances.settle();
  enter(node(done, 'level'), entrances);
  frames[0]?.();
  assert.deepEqual(done, ['read quest', 'write quest']);
  frames[1]?.();
  assert.deepEqual(done, ['read quest', 'write quest', 'read level', 'write level']);
});

void test('a piece that already leaves is not called in again', (): void => {
  const { entrances, done } = bench();
  const going: Entering = node(done, 'xp', 'out');
  enter(going, entrances);
  entrances.settle();
  assert.equal(going.classList.contains('in'), false);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settle } from '../../test/backend-support.ts';
import { fetchedInTurn } from './bitmap-texture.ts';
import type { BitmapSource } from './bitmap-texture.ts';

const NOTHING = (): void => undefined;

interface Decoded {
  readonly width: number;
}

function source(fetched: string[]): BitmapSource<Decoded> {
  return {
    fetch: (url: string): Promise<Blob> => {
      fetched.push(url);
      return Promise.resolve(new Blob([]));
    },
    decode: (): Promise<Decoded> => Promise.resolve({ width: 4 }),
    flipsRows: (): Promise<boolean> => Promise.resolve(true),
    close: NOTHING,
  };
}

void test('a picture is asked for only once its turn has come, and at once after that', async (): Promise<void> => {
  const fetched: string[] = [];
  let begin: () => void = NOTHING;
  const turn: Promise<void> = new Promise<void>((resolve: () => void): void => {
    begin = resolve;
  });
  const waiting: BitmapSource<Decoded> | null = fetchedInTurn(source(fetched), (): Promise<void> => turn);
  assert.ok(waiting !== null);
  void waiting.fetch('dirt.webp');
  await settle();
  assert.deepEqual(fetched, []);
  begin();
  await settle();
  assert.deepEqual(fetched, ['dirt.webp']);
  await waiting.fetch('stone.webp');
  assert.deepEqual(fetched, ['dirt.webp', 'stone.webp']);
});

void test('a browser that cannot decode pictures off the page keeps its own way of loading', (): void => {
  assert.equal(fetchedInTurn<Decoded>(null, (): Promise<void> => Promise.resolve()), null);
});

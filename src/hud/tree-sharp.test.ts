import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSharpShelf, type SharpShelf } from './tree-sharp.ts';

interface Bench {
  readonly shelf: SharpShelf<string>;
  readonly made: string[];
  readonly drawn: (keys: readonly string[]) => readonly (string | null)[];
  readonly readied: () => number;
}

function bench(limit: number, broken: string = ''): Bench {
  const made: string[] = [];
  let readied: number = 0;
  const shelf: SharpShelf<string> = createSharpShelf<string>(limit, async (key: string): Promise<string | null> => {
    await Promise.resolve();
    made.push(key);
    if (key === broken) throw new Error('cannot draw this one');
    return `sharp ${key}`;
  }, (): void => { readied += 1; });
  return {
    shelf,
    made,
    readied: (): number => readied,
    drawn: (keys: readonly string[]): readonly (string | null)[] => {
      shelf.begin();
      return keys.map((key: string): string | null => shelf.want(key));
    },
  };
}

async function atRest(shelf: SharpShelf<string>, frames: number = 12): Promise<void> {
  if (frames === 0) return;
  shelf.step();
  await new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
  await atRest(shelf, frames - 1);
}

void test('what is zoomed in on is sharpened in one step, once all of it is ready', async (): Promise<void> => {
  const { shelf, drawn, readied, made } = bench(4);
  assert.deepEqual(drawn(['a', 'b', 'a']), [null, null, null]);
  await atRest(shelf);
  assert.equal(readied(), 1);
  assert.deepEqual(drawn(['a', 'b', 'a']), ['sharp a', 'sharp b', 'sharp a']);
  await atRest(shelf);
  assert.deepEqual(made, ['a', 'b']);
  assert.equal(readied(), 1);
});

void test('the pictures drawn longest ago make room, and the ones on screen never do', async (): Promise<void> => {
  const { shelf, drawn, made } = bench(2);
  drawn(['a', 'b']);
  await atRest(shelf);
  drawn(['b', 'c']);
  await atRest(shelf);
  assert.deepEqual(drawn(['b', 'c']), ['sharp b', 'sharp c']);
  drawn(['a']);
  await atRest(shelf);
  assert.deepEqual(made, ['a', 'b', 'c', 'a']);
});

void test('a view with more pictures than fit settles instead of making them for ever', async (): Promise<void> => {
  const { shelf, drawn, made, readied } = bench(2);
  drawn(['a', 'b', 'c', 'd']);
  await atRest(shelf);
  assert.deepEqual(drawn(['a', 'b', 'c', 'd']), ['sharp a', 'sharp b', null, null]);
  await atRest(shelf);
  assert.deepEqual(made, ['a', 'b']);
  assert.equal(readied(), 1);
});

void test('moving on drops what was still waiting, and closing the tree drops everything', async (): Promise<void> => {
  const { shelf, drawn, made, readied } = bench(4);
  drawn(['a', 'b', 'c']);
  shelf.step();
  drawn(['d']);
  await atRest(shelf);
  assert.deepEqual(made, ['a', 'd']);
  drawn(['e']);
  shelf.step();
  shelf.clear();
  await atRest(shelf);
  assert.equal(readied(), 1);
  assert.deepEqual(drawn(['a', 'd', 'e']), [null, null, null]);
});

void test('a picture that cannot be drawn is tried once each time the tree is open, and leaves the others alone', async (): Promise<void> => {
  const { shelf, drawn, made } = bench(4, 'a');
  drawn(['a', 'b']);
  await atRest(shelf);
  assert.deepEqual(drawn(['a', 'b']), [null, 'sharp b']);
  await atRest(shelf);
  assert.deepEqual(made, ['a', 'b']);
  shelf.clear();
  drawn(['a']);
  await atRest(shelf);
  assert.deepEqual(made, ['a', 'b', 'a']);
});

void test('nothing is made while the view still moves, and only one picture in a frame at rest', async (): Promise<void> => {
  const { shelf, drawn, made } = bench(4);
  drawn(['a', 'b', 'c']);
  await atRest(shelf, 0);
  assert.deepEqual(made, []);
  shelf.step();
  shelf.step();
  await new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
  assert.deepEqual(made, ['a']);
});

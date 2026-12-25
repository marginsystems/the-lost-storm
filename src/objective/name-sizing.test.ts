import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entrances } from '../hud/entrances.ts';
import { createEntrances } from '../hud/entrances.ts';
import type { NameBox } from './arrow-name.ts';
import type { NameSizing } from './name-sizing.ts';
import { createNameSizing } from './name-sizing.ts';

const SHORT: NameBox = { width: 90, height: 24 };
const LONG: NameBox = { width: 160, height: 24 };

interface Page {
  readonly sizing: NameSizing;
  readonly entrances: Entrances;
  readonly reads: () => number;
  readonly write: (box: NameBox) => void;
}

function page(): Page {
  let written: NameBox = SHORT;
  let reads: number = 0;
  const entrances: Entrances = createEntrances({ request: (): void => undefined });
  const read = (): NameBox => {
    reads += 1;
    return written;
  };
  return {
    sizing: createNameSizing(read, entrances),
    entrances,
    reads: (): number => reads,
    write: (box: NameBox): void => {
      written = box;
    },
  };
}

void test('a name is never measured in the frame that writes it, only in the next reading step', (): void => {
  const { sizing, entrances, reads }: Page = page();
  sizing.renamed(false);
  assert.equal(reads(), 0);
  assert.equal(sizing.box(), null);
  entrances.settle();
  assert.equal(reads(), 1);
  assert.deepEqual(sizing.box(), SHORT);
});

void test('a name that changes while it shows keeps its place until the new one is measured', (): void => {
  const { sizing, entrances, write }: Page = page();
  sizing.renamed(false);
  entrances.settle();
  write(LONG);
  sizing.renamed(true);
  assert.deepEqual(sizing.box(), SHORT);
  entrances.settle();
  assert.deepEqual(sizing.box(), LONG);
});

void test('a name that changed out of sight waits for its own size before it shows again', (): void => {
  const { sizing, entrances, write }: Page = page();
  sizing.renamed(false);
  entrances.settle();
  write(LONG);
  sizing.renamed(false);
  assert.equal(sizing.box(), null);
  entrances.settle();
  assert.deepEqual(sizing.box(), LONG);
});

void test('the regular look at the page measures a name that already shows', (): void => {
  const { sizing, entrances, write }: Page = page();
  sizing.renamed(false);
  entrances.settle();
  write(LONG);
  sizing.measure();
  assert.deepEqual(sizing.box(), LONG);
});

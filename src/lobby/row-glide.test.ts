import assert from 'node:assert/strict';
import { test } from 'node:test';
import { glideRows, ROW_GLIDE } from './row-glide.ts';
import type { GlideFrame, GlideRow } from './row-glide.ts';

interface Row extends GlideRow {
  place: number;
  drift: number;
  isConnected: boolean;
  readonly classes: Set<string>;
  readonly from: () => string | undefined;
}

function rowAt(place: number): Row {
  const classes: Set<string> = new Set<string>();
  const values: Map<string, string> = new Map<string, string>();
  const made: Row = {
    place,
    drift: 0,
    isConnected: true,
    classes,
    from: (): string | undefined => values.get(ROW_GLIDE.from),
    classList: {
      add: (...names: string[]): void => {
        for (const name of names) classes.add(name);
      },
      remove: (...names: string[]): void => {
        for (const name of names) classes.delete(name);
      },
    },
    style: {
      setProperty: (name: string, value: string): void => {
        values.set(name, value);
      },
    },
    getBoundingClientRect: (): { readonly top: number } => ({ top: made.place + (classes.has(ROW_GLIDE.glidingClass) ? made.drift : 0) }),
  };
  return made;
}

const STILL: GlideFrame = { getBoundingClientRect: (): { readonly top: number } => ({ top: 0 }) };

void test('a row pushed down by a new card starts where it was seen, and a row that stays is left alone', (): void => {
  const first: Row = rowAt(0);
  const last: Row = rowAt(56);
  glideRows(STILL, [first, last], (): void => {
    last.place = 112;
  });
  assert.equal(last.from(), '-56px');
  assert.ok(last.classes.has(ROW_GLIDE.glidingClass));
  assert.ok(!first.classes.has(ROW_GLIDE.glidingClass));
});

void test('a row still on its way starts its next move from where it is, not from where it was going', (): void => {
  const row: Row = rowAt(56);
  glideRows(STILL, [row], (): void => {
    row.place = 112;
  });
  row.drift = -20;
  glideRows(STILL, [row], (): void => {
    row.place = 168;
  });
  assert.equal(row.from(), '-76px');
});

void test('a list that moves as a whole does not move its rows a second time, and a removed row is skipped', (): void => {
  let top: number = 200;
  const row: Row = rowAt(256);
  const gone: Row = rowAt(200);
  glideRows({ getBoundingClientRect: (): { readonly top: number } => ({ top }) }, [row, gone], (): void => {
    top = 80;
    row.place = 136;
    gone.isConnected = false;
    gone.place = 0;
  });
  assert.equal(row.classes.size, 0);
  assert.equal(gone.classes.size, 0);
});

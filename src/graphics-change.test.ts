import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GraphicsChange, GraphicsWish } from './graphics-change.ts';
import { createGraphicsChange, restWaits } from './graphics-change.ts';
import { AUTO_DISPLAY } from './settings/display.ts';
import type { Quality } from './settings/settings.ts';
import { PRESETS } from './settings/settings.ts';

interface Preparing {
  readonly quality: string;
  readonly live: () => boolean;
  readonly finish: () => void;
  readonly fail: () => void;
}

interface Bench {
  readonly change: GraphicsChange;
  readonly applied: string[];
  readonly preparing: Preparing[];
  readonly told: boolean[];
  readonly warmed: () => number;
  readonly pick: (quality: Quality, density?: number) => void;
  readonly cover: (on: boolean) => void;
}

const nameOf = ({ preset }: GraphicsWish): string => `${preset.shadows ? 'shadows' : 'flat'} ${preset.lights} ${preset.effectsDensity}`;
const LOW: string = 'flat 2 0.35';
const MEDIUM: string = 'shadows 4 0.7';
const HIGH: string = 'shadows 6 1';

function bench(): Bench {
  let wish: GraphicsWish = { preset: PRESETS.medium, display: AUTO_DISPLAY };
  let covered: boolean = false;
  let warmed: number = 0;
  const applied: string[] = [];
  const preparing: Preparing[] = [];
  const told: boolean[] = [];
  const change: GraphicsChange = createGraphicsChange({
    wish: (): GraphicsWish => wish,
    shown: (): boolean => !covered,
    look: ({ preset }: GraphicsWish): string => `${preset.shadows} ${preset.lights}`,
    prepare: (asked: GraphicsWish, live: () => boolean): Promise<void> => new Promise<void>((resolve: () => void, reject: (reason: Error) => void): void => void preparing.push({ quality: nameOf(asked), live, finish: resolve, fail: (): void => reject(new Error('context lost')) })),
    apply: (next: GraphicsWish): void => void applied.push(nameOf(next)),
    preparing: (on: boolean): void => {
      told.push(on);
      change.ask();
    },
    changed: (): void => {
      warmed += 1;
    },
  });
  return {
    change,
    applied,
    preparing,
    told,
    warmed: (): number => warmed,
    pick: (quality: Quality, density: number = PRESETS[quality].effectsDensity): void => {
      wish = { preset: { ...PRESETS[quality], effectsDensity: density }, display: AUTO_DISPLAY };
      change.ask();
    },
    cover: (on: boolean): void => {
      covered = on;
    },
  };
}

const later = (): Promise<void> => new Promise<void>((resolve: () => void): void => void setImmediate(resolve));

void test('the old look stays until the shaders of the new one are ready, then the rest is warmed', async (): Promise<void> => {
  const { applied, preparing, told, warmed, pick } = bench();
  assert.deepEqual(applied, [MEDIUM]);
  pick('low');
  await later();
  assert.deepEqual(applied, [MEDIUM]);
  assert.equal(told.at(-1), true);
  preparing[0]?.finish();
  await later();
  assert.deepEqual(applied, [MEDIUM, LOW]);
  assert.equal(told.at(-1), false);
  assert.equal(warmed(), 1);
});

void test('a change that needs no new shader applies on the same frame', (): void => {
  const { applied, preparing, pick } = bench();
  pick('medium', 0.2);
  assert.deepEqual(applied, [MEDIUM, 'shadows 4 0.2']);
  assert.equal(preparing.length, 0);
});

void test('a second choice stops the first, and only the second is shown', async (): Promise<void> => {
  const { applied, preparing, pick } = bench();
  pick('low');
  pick('high');
  assert.deepEqual(preparing.map(({ quality, live }: Preparing): [string, boolean] => [quality, live()]), [[LOW, false], [HIGH, true]]);
  preparing[0]?.finish();
  await later();
  assert.deepEqual(applied, [MEDIUM]);
  preparing[1]?.finish();
  await later();
  assert.deepEqual(applied, [MEDIUM, HIGH]);
});

void test('going back to the look on screen drops the one being prepared', async (): Promise<void> => {
  const { applied, preparing, told, pick } = bench();
  pick('low');
  pick('medium');
  assert.equal(preparing[0]?.live(), false);
  assert.equal(told.at(-1), false);
  preparing[0].finish();
  await later();
  assert.deepEqual(applied, [MEDIUM, MEDIUM]);
});

void test('asking again for the look being prepared starts nothing new and keeps the latest details', async (): Promise<void> => {
  const { applied, preparing, pick } = bench();
  pick('low');
  pick('low', 0.1);
  assert.equal(preparing.length, 1);
  preparing[0]?.finish();
  await later();
  assert.deepEqual(applied, [MEDIUM, 'flat 2 0.1']);
});

void test('a new area takes the coming look under its cover, and a change made under cover applies at once', (): void => {
  const { change, applied, preparing, pick, cover } = bench();
  pick('low');
  change.settle();
  assert.deepEqual(applied, [MEDIUM, LOW]);
  assert.equal(preparing[0]?.live(), false);
  cover(true);
  pick('high');
  assert.deepEqual(applied, [MEDIUM, LOW, HIGH]);
  assert.equal(preparing.length, 1);
  change.settle();
  assert.equal(applied.length, 3);
});

void test('the new look is shown even when preparing it fails', async (): Promise<void> => {
  const { applied, preparing, pick } = bench();
  pick('low');
  preparing[0]?.fail();
  await later();
  assert.deepEqual(applied, [MEDIUM, LOW]);
});

const yes = (): boolean => true;
const no = (): boolean => false;

void test('what is still to come waits for a fight, and for the menu only where building a shader holds the frames', (): void => {
  assert.equal(restWaits({ live: yes, busy: no, menuOpen: no, buildsHoldFrames: false }), false);
  assert.equal(restWaits({ live: yes, busy: yes, menuOpen: yes, buildsHoldFrames: false }), true);
  assert.equal(restWaits({ live: yes, busy: no, menuOpen: no, buildsHoldFrames: true }), true);
  assert.equal(restWaits({ live: yes, busy: no, menuOpen: yes, buildsHoldFrames: true }), false);
  assert.equal(restWaits({ live: no, busy: yes, menuOpen: no, buildsHoldFrames: true }), false);
});

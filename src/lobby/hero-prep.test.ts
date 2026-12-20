import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHeroGate } from './hero-hold.ts';
import type { HeroGate } from './hero-hold.ts';
import { createHeroPrep } from './hero-prep.ts';
import type { HeroLooks, HeroPrep } from './hero-prep.ts';

interface Step {
  readonly name: string;
  readonly done: () => void;
}

interface Bench {
  readonly gate: HeroGate;
  readonly prep: HeroPrep;
  readonly steps: Step[];
  readonly looks: (hero: string) => HeroLooks;
  readonly names: () => string[];
  readonly finish: (name: string) => Promise<void>;
}

function turns(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
}

function bench(bounded: (work: Promise<void>) => Promise<unknown> = (work: Promise<void>): Promise<void> => work): Bench {
  const gate: HeroGate = createHeroGate();
  const steps: Step[] = [];
  const step = (name: string): Promise<void> => new Promise<void>((resolve: () => void): void => void steps.push({ name, done: resolve }));
  return {
    gate,
    prep: createHeroPrep(gate, bounded),
    steps,
    looks: (hero: string): HeroLooks => ({ faded: (): Promise<void> => step(`${hero} faded`), solid: (): Promise<void> => step(`${hero} solid`) }),
    names: (): string[] => steps.map((made: Step): string => made.name),
    finish: async (name: string): Promise<void> => {
      steps.find((made: Step): boolean => made.name === name)?.done();
      await turns();
    },
  };
}

void test('a body swapped behind the cover is prepared once, for the look the cover lifts on', async (): Promise<void> => {
  const { gate, prep, looks, names, finish } = bench();
  gate.change('cover');
  void prep.ready(looks('mage'));
  assert.deepEqual(names(), ['mage solid']);
  assert.equal(prep.running, true);
  await finish('mage solid');
  assert.equal(gate.hold, 'none');
  assert.equal(prep.running, false);
});

void test('a body that fades back in is prepared for the fade and then for standing solid', async (): Promise<void> => {
  const { gate, prep, looks, names, finish } = bench();
  gate.change('presence');
  void prep.ready(looks('man'));
  assert.deepEqual(names(), ['man faded']);
  await finish('man faded');
  assert.deepEqual(names(), ['man faded', 'man solid']);
  assert.equal(gate.hold, 'presence');
  await finish('man solid');
  assert.equal(gate.hold, 'none');
});

void test('a new body starts at once and is shown when it is ready, however long the one before it takes', async (): Promise<void> => {
  const { gate, prep, looks, names, finish } = bench();
  gate.change('cover');
  void prep.ready(looks('man'));
  gate.change('cover');
  void prep.ready(looks('mage'));
  assert.deepEqual(names(), ['man solid', 'mage solid']);
  await finish('mage solid');
  assert.equal(gate.hold, 'none');
  assert.equal(prep.running, false);
  await finish('man solid');
  assert.equal(gate.hold, 'none');
});

void test('an older body that finishes first never uncovers the new one', async (): Promise<void> => {
  const { gate, prep, looks, finish } = bench();
  gate.change('cover');
  void prep.ready(looks('man'));
  gate.change('cover');
  void prep.ready(looks('mage'));
  await finish('man solid');
  assert.equal(gate.hold, 'cover');
  assert.equal(prep.running, true);
  await finish('mage solid');
  assert.equal(gate.hold, 'none');
});

void test('a body replaced while its fade is prepared does not go on to its solid look', async (): Promise<void> => {
  const { gate, prep, looks, names, finish } = bench();
  gate.change('presence');
  void prep.ready(looks('man'));
  gate.change('cover');
  void prep.ready(looks('mage'));
  await finish('man faded');
  assert.deepEqual(names(), ['man faded', 'mage solid']);
});

void test('a wait that runs out shows the body, and asking again while one is prepared starts nothing new', async (): Promise<void> => {
  const ends: (() => void)[] = [];
  const { gate, prep, looks, names } = bench((): Promise<void> => new Promise<void>((resolve: () => void): void => void ends.push(resolve)));
  gate.change('cover');
  const first: Promise<void> = prep.ready(looks('mage'));
  assert.equal(prep.ready(looks('mage')), first);
  assert.deepEqual(names(), ['mage solid']);
  for (const end of ends) end();
  await first;
  assert.equal(gate.hold, 'none');
});

void test('with no body standing the hold is let go at once', async (): Promise<void> => {
  const { gate, prep } = bench();
  gate.change('cover');
  await prep.ready(null);
  assert.equal(gate.hold, 'none');
  assert.equal(prep.running, false);
});

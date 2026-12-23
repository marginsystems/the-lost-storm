import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HeroDrops } from './hero-drops.ts';
import { createHeroDrops } from './hero-drops.ts';

interface Waiting {
  readonly rig: string;
  readonly arrived: () => void;
}

interface Bench {
  readonly drops: HeroDrops;
  readonly log: string[];
  readonly arrive: (rig: string) => void;
  rig: string;
}

function bench(): Bench {
  const log: string[] = [];
  const waiting: Waiting[] = [];
  const made: Bench = {
    log,
    rig: 'man',
    arrive: (rig: string): void => {
      const load: Waiting | undefined = waiting.find((entry: Waiting): boolean => entry.rig === rig);
      assert.ok(load !== undefined, `no load of ${rig} is on its way`);
      waiting.splice(waiting.indexOf(load), 1);
      load.arrived();
    },
    drops: createHeroDrops({
      rig: (): string => made.rig,
      load: (rig: string): Promise<void> => {
        log.push(`load ${rig}`);
        return new Promise<void>((resolve: () => void): void => void waiting.push({ rig, arrived: resolve }));
      },
      ready: (rig: string, onTitle: () => boolean): Promise<void> => {
        log.push(`ready ${rig}${onTitle() ? ' on the title' : ''}`);
        return Promise.resolve();
      },
    }),
  };
  return made;
}

const onTitle = (): boolean => true;
const away = (): boolean => false;

void test('the drops of the chosen hero are loaded first and made ready after', async (): Promise<void> => {
  const made: Bench = bench();
  const begun: Promise<void> = made.drops.begin(onTitle);
  assert.deepEqual(made.log, ['load man']);
  made.arrive('man');
  await begun;
  assert.deepEqual(made.log, ['load man', 'ready man on the title']);
});

void test('a hero picked before the background work begins starts no load of its own', async (): Promise<void> => {
  const made: Bench = bench();
  made.rig = 'mage';
  await made.drops.follow(away);
  assert.deepEqual(made.log, []);
});

void test('a hero picked later gets drops of their own, once', async (): Promise<void> => {
  const made: Bench = bench();
  const begun: Promise<void> = made.drops.begin(onTitle);
  made.arrive('man');
  await begun;
  await made.drops.follow(away);
  made.rig = 'mage';
  const followed: Promise<void> = made.drops.follow(away);
  await made.drops.follow(away);
  made.arrive('mage');
  await followed;
  assert.deepEqual(made.log, ['load man', 'ready man on the title', 'load mage', 'ready mage']);
});

void test('a hero who was put back while the models were on their way is not made ready', async (): Promise<void> => {
  const made: Bench = bench();
  const begun: Promise<void> = made.drops.begin(onTitle);
  made.rig = 'mage';
  const followed: Promise<void> = made.drops.follow(away);
  made.arrive('man');
  await begun;
  assert.deepEqual(made.log, ['load man', 'load mage']);
  made.arrive('mage');
  await followed;
  assert.deepEqual(made.log, ['load man', 'load mage', 'ready mage']);
});

void test('a hero picked again while the first load is still on its way is made ready once', async (): Promise<void> => {
  const made: Bench = bench();
  const begun: Promise<void> = made.drops.begin(onTitle);
  made.rig = 'mage';
  const left: Promise<void> = made.drops.follow(away);
  made.rig = 'man';
  const back: Promise<void> = made.drops.follow(away);
  for (const rig of ['man', 'mage', 'man']) made.arrive(rig);
  await Promise.all([begun, left, back]);
  assert.deepEqual(made.log, ['load man', 'load mage', 'load man', 'ready man']);
});

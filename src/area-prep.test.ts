import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { Content, ZoneDef } from '../sim/content/types.ts';
import type { Gate } from '../test/next-area-support.ts';
import { gate } from '../test/next-area-support.ts';
import { settle } from '../test/backend-support.ts';
import { zoneOf } from '../test/support.ts';
import type { AreaPrep, LoadBodies } from './area-prep.ts';
import { createAreaPrep } from './area-prep.ts';
import type { FramePacer } from './render/paced-work.ts';
import type { AheadPace } from './render/shaders-ahead.ts';

const CONTENT: Content = loadContent();
const MIST: ZoneDef = zoneOf(CONTENT, 'between');
const HALL: ZoneDef = zoneOf(CONTENT, 'hall_of_time');
const PACER: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };
const PACE: AheadPace = { build: PACER, draw: PACER, links: 1 };
const ALL: readonly string[] = ['raise', 'bodies', 'stand-ins', 'carried', 'drops', 'drawn'];

interface Place {
  here: ZoneDef;
  view: object;
}

interface BenchWork {
  readonly files?: Promise<boolean>;
  readonly area?: ZoneDef | null;
  readonly after?: (what: string, place: Place) => void;
  readonly whole?: boolean;
}

interface Bench {
  readonly prepare: AreaPrep;
  readonly bodies: LoadBodies;
  readonly log: string[];
}

function bench({ files = Promise.resolve(true), area = HALL, after = (): void => undefined, whole = true }: BenchWork): Bench {
  const log: string[] = [];
  const place: Place = { here: MIST, view: {} };
  const step = (what: string): (() => Promise<void>) => (): Promise<void> => {
    log.push(what);
    after(what, place);
    return Promise.resolve();
  };
  const raise: () => Promise<void> = step('raise');
  const prepare: AreaPrep = createAreaPrep({
    ahead: {
      nextArea: async (): Promise<ZoneDef | null> => {
        await raise();
        return area;
      },
      standIns: step('stand-ins'),
      carried: step('carried'),
      drops: step('drops'),
      drawn: step('drawn'),
      whole: (): boolean => whole,
    },
    files: (): Promise<boolean> => files,
    here: (): ZoneDef => place.here,
    view: (): object => place.view,
    held: (): boolean => false,
    warn: (text: string): void => void log.push(text),
  });
  return { prepare, bodies: step('bodies'), log };
}

void test('the area is raised, then whoever stands in it, what the hero brings and what can drop, and all of it is drawn', async (): Promise<void> => {
  const { prepare, bodies, log } = bench({});
  assert.equal(await prepare(PACE, bodies), true);
  assert.deepEqual(log, ALL);
});

void test('the bodies are asked for only once every file of the area itself is in', async (): Promise<void> => {
  const { promise, open }: Gate = gate();
  const { prepare, bodies, log } = bench({ files: promise.then((): boolean => true) });
  const preparing: Promise<boolean> = prepare(PACE, bodies);
  await settle();
  assert.deepEqual(log, ['raise']);
  open();
  assert.equal(await preparing, true);
  assert.deepEqual(log, ALL);
});

void test('an area that could not be raised loads no bodies and prepares nothing more', async (): Promise<void> => {
  const { prepare, bodies, log } = bench({ files: Promise.resolve(false), area: null });
  assert.equal(await prepare(PACE, bodies), false);
  assert.deepEqual(log, ['raise']);
});

void test('a hero who walks through the door meanwhile is prepared for no further', async (): Promise<void> => {
  const { prepare, bodies, log } = bench({ after: (what: string, place: Place): void => {
    if (what === 'stand-ins') place.here = HALL;
  } });
  assert.equal(await prepare(PACE, bodies), false);
  assert.deepEqual(log, ['raise', 'bodies', 'stand-ins']);
});

void test('what was prepared for a mist that is built anew does not count as done', async (): Promise<void> => {
  const { prepare, bodies, log } = bench({ after: (what: string, place: Place): void => {
    if (what === 'carried') place.view = {};
  } });
  assert.equal(await prepare(PACE, bodies), false);
  assert.deepEqual(log, ['raise', 'bodies', 'stand-ins', 'carried']);
});

void test('an area of which something could not be built or drawn does not count as done', async (): Promise<void> => {
  const { prepare, bodies, log } = bench({ whole: false });
  assert.equal(await prepare(PACE, bodies), false);
  assert.deepEqual(log, ALL);
});

void test('bodies that fail to load are told, and the area is prepared without them', async (): Promise<void> => {
  const { prepare, log } = bench({});
  assert.equal(await prepare(PACE, (): Promise<void> => Promise.reject(new Error('no network'))), true);
  assert.deepEqual(log, ['raise', 'Loading the bodies of the area ahead failed: Error: no network', 'stand-ins', 'carried', 'drops', 'drawn']);
});

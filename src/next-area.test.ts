import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { Content, ZoneDef } from '../sim/content/types.ts';
import type { Gate } from '../test/next-area-support.ts';
import { gate, plainRaisedView } from '../test/next-area-support.ts';
import { zoneOf } from '../test/support.ts';
import type { NextArea } from './next-area.ts';
import { createNextArea, NEXT_AREA } from './next-area.ts';
import { PACED_WORK } from './render/paced-work.ts';
import type { RaisedView, RaisePace } from './render/zone-view-types.ts';

const CONTENT: Content = loadContent();
const MIST: ZoneDef = zoneOf(CONTENT, 'between');
const HALL: ZoneDef = zoneOf(CONTENT, 'hall_of_time');
const FIRE: ZoneDef = zoneOf(CONTENT, 'hideout');

interface Bench {
  readonly area: NextArea;
  readonly log: string[];
  readonly paces: RaisePace[];
  readonly fetching: (() => boolean)[];
  readonly raised: RaisedView;
  readonly finish: () => void;
  here: ZoneDef;
  next: ZoneDef | null;
}

function bench(broken: boolean = false): Bench {
  const log: string[] = [];
  const paces: RaisePace[] = [];
  const fetching: (() => boolean)[] = [];
  const raised: RaisedView = plainRaisedView(HALL, log);
  const { promise: built, open: finish }: Gate = gate();
  const state: Bench = {
    log,
    paces,
    fetching,
    raised,
    finish,
    here: MIST,
    next: HALL,
    area: createNextArea({
      here: (): ZoneDef => state.here,
      next: (): ZoneDef | null => state.next,
      fetch: (zone: ZoneDef, live: () => boolean): Promise<void> => {
        log.push(`fetch ${zone.id}`);
        fetching.push(live);
        return broken ? Promise.reject(new Error('offline')) : Promise.resolve();
      },
      raise: async (zone: ZoneDef, pace: RaisePace): Promise<RaisedView> => {
        log.push(`raise ${zone.id}`);
        paces.push(pace);
        await built;
        return raised;
      },
      pacer: { now: (): number => 0, next: (): Promise<void> => Promise.resolve() },
      warn: (text: string): void => void log.push(text),
    }),
  };
  return state;
}

const free = (): boolean => false;

void test('the next area is raised once and handed over at its door', async (): Promise<void> => {
  const { area, log, raised, finish }: Bench = bench();
  finish();
  assert.equal(await area.begin(free), raised);
  assert.equal(await area.begin(free), raised);
  assert.deepEqual(log, ['fetch hall_of_time', 'raise hall_of_time']);
});

void test('the area is given to the hero who walks into it, and only once', async (): Promise<void> => {
  const made: Bench = bench();
  made.finish();
  await made.area.begin(free);
  made.here = HALL;
  made.next = null;
  assert.equal(await made.area.take(), made.raised);
  assert.equal(await made.area.take(), null);
  assert.deepEqual(made.log.filter((line: string): boolean => line.startsWith('drop')), []);
});

void test('an area the hero turned away from is let go', async (): Promise<void> => {
  const made: Bench = bench();
  made.finish();
  await made.area.begin(free);
  made.here = FIRE;
  made.next = null;
  assert.equal(await made.area.take(), null);
  await Promise.resolve();
  assert.equal(made.log.at(-1), 'drop hall_of_time');
});

void test('an area the hero turned away from while its files still load is neither loaded further nor raised', async (): Promise<void> => {
  const made: Bench = bench();
  made.finish();
  const begun: Promise<RaisedView | null> = made.area.begin(free);
  assert.equal(made.fetching[0]?.(), true);
  made.here = FIRE;
  made.next = null;
  assert.equal(await made.area.take(), null);
  assert.equal(made.fetching[0](), false);
  assert.equal(await begun, null);
  assert.deepEqual(made.log, ['fetch hall_of_time']);
});

void test('an area that still comes next stays ready when the hero starts the mist again', async (): Promise<void> => {
  const made: Bench = bench();
  made.finish();
  await made.area.begin(free);
  assert.equal(await made.area.take(), null);
  made.here = HALL;
  made.next = null;
  assert.equal(await made.area.take(), made.raised);
});

void test('a hero at the door before the area is done waits for the rest of it, no longer held back and in bigger steps', async (): Promise<void> => {
  const made: Bench = bench();
  const begun: Promise<RaisedView | null> = made.area.begin((): boolean => true);
  await Promise.resolve();
  await Promise.resolve();
  const pace: RaisePace | undefined = made.paces[0];
  assert.ok(pace !== undefined);
  assert.equal(pace.budget(), PACED_WORK.frameBudgetMs);
  made.here = HALL;
  made.next = null;
  const taken: Promise<RaisedView | null> = made.area.take();
  assert.equal(pace.budget(), NEXT_AREA.coveredBudgetMs);
  await pace.pacer.next();
  made.finish();
  assert.equal(await taken, made.raised);
  assert.equal(await begun, null);
});

void test('with no area to come nothing is raised, and one that fails leaves the door to build it as before', async (): Promise<void> => {
  const none: Bench = bench();
  none.next = null;
  assert.equal(await none.area.begin(free), null);
  assert.deepEqual(none.log, []);
  const broken: Bench = bench(true);
  assert.equal(await broken.area.begin(free), null);
  broken.here = HALL;
  assert.equal(await broken.area.take(), null);
  assert.deepEqual(broken.log, ['fetch hall_of_time', 'Raising hall_of_time ahead failed: Error: offline']);
});

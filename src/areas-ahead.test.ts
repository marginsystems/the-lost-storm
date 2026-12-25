import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { Content, ZoneDef } from '../sim/content/types.ts';
import { zoneOf } from '../test/support.ts';
import { AREAS_AHEAD, followAreas } from './areas-ahead.ts';

const CONTENT: Content = loadContent();
const HALL: ZoneDef = zoneOf(CONTENT, 'hall_of_time');
const FIRE: ZoneDef = zoneOf(CONTENT, 'hideout');
const GROUND: ZoneDef = zoneOf(CONTENT, 'proving_ground');
const GATE: ZoneDef = zoneOf(CONTENT, 'keepers_gate');

interface Bench {
  readonly log: string[];
  readonly look: () => Promise<void>;
  here: ZoneDef;
  next: ZoneDef | null;
  broken: boolean;
}

function bench(): Bench {
  const log: string[] = [];
  const waiting: (() => void)[] = [];
  const state: Bench = {
    log,
    here: HALL,
    next: FIRE,
    broken: false,
    look: async (): Promise<void> => {
      waiting.shift()?.();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    },
  };
  followAreas({
    here: (): ZoneDef => state.here,
    next: (): ZoneDef | null => state.next,
    prepare: (): Promise<void> => {
      log.push(`${state.here.id} > ${state.next?.id ?? 'nothing'}`);
      return state.broken ? Promise.reject(new Error('lost')) : Promise.resolve();
    },
    timers: {
      after: (ms: number, task: () => void): (() => void) => {
        assert.equal(ms, AREAS_AHEAD.lookMs);
        waiting.push(task);
        return (): void => undefined;
      },
    },
    warn: (text: string): void => void log.push(text),
  });
  return state;
}

void test('the area prepared on the title is not prepared again', async (): Promise<void> => {
  const made: Bench = bench();
  await made.look();
  await made.look();
  assert.deepEqual(made.log, []);
});

void test('every area the hero comes to has its own next one prepared once', async (): Promise<void> => {
  const made: Bench = bench();
  made.here = FIRE;
  made.next = GROUND;
  await made.look();
  await made.look();
  assert.deepEqual(made.log, ['hideout > proving_ground']);
});

void test('a way that opens during the visit is prepared then', async (): Promise<void> => {
  const made: Bench = bench();
  made.next = null;
  await made.look();
  made.next = GATE;
  await made.look();
  assert.deepEqual(made.log, ['hall_of_time > keepers_gate']);
});

void test('the same way is prepared again after a visit elsewhere', async (): Promise<void> => {
  const made: Bench = bench();
  made.here = GATE;
  made.next = null;
  await made.look();
  made.here = HALL;
  made.next = FIRE;
  await made.look();
  assert.deepEqual(made.log, ['hall_of_time > hideout']);
});

void test('a preparation that fails is reported and the looking goes on', async (): Promise<void> => {
  const made: Bench = bench();
  made.here = FIRE;
  made.next = GROUND;
  made.broken = true;
  await made.look();
  made.broken = false;
  made.here = HALL;
  made.next = GATE;
  await made.look();
  assert.deepEqual(made.log, ['hideout > proving_ground', 'Preparing proving_ground ahead failed: Error: lost', 'hall_of_time > keepers_gate']);
});

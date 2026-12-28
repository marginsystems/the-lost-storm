import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { Content, ZoneDef } from '../sim/content/types.ts';
import { gate, type Gate, plainRaisedView } from '../test/next-area-support.ts';
import { zoneOf } from '../test/support.ts';
import { createNextArea, type NextArea } from './next-area.ts';
import type { RaisedView } from './render/zone-view-types.ts';

const CONTENT: Content = loadContent();
const HALL: ZoneDef = zoneOf(CONTENT, 'hall_of_time');

interface Visit {
  readonly waiting: Gate;
  readonly area: NextArea;
  readonly log: string[];
  here: ZoneDef;
  playing: boolean;
}

function visit(): Visit {
  const waiting: Gate = gate();
  const log: string[] = [];
  const state: Visit = {
    waiting,
    log,
    playing: false,
    here: zoneOf(CONTENT, 'between'),
    area: createNextArea({
      here: (): ZoneDef => state.here,
      next: (): ZoneDef => HALL,
      active: (): boolean => state.playing,
      fetch: async (_zone: ZoneDef, live: () => boolean): Promise<void> => {
        log.push('fetch');
        await waiting.promise;
        if (live()) log.push('decode');
      },
      raise: (zone: ZoneDef): Promise<RaisedView> => {
        log.push('raise');
        return Promise.resolve(plainRaisedView(zone, log));
      },
      pacer: { now: (): number => 0, next: (): Promise<void> => Promise.resolve() },
      warn: (message: string): void => assert.fail(message),
    }),
  };
  return state;
}

const free = (): boolean => false;

void test('the lobby starts no speculative work, and returning to it during fetch cancels construction until play resumes', async (): Promise<void> => {
  const state: Visit = visit();
  assert.equal(await state.area.begin(free), null);
  assert.deepEqual(state.log, []);
  state.playing = true;
  const first: Promise<RaisedView | null> = state.area.begin(free);
  state.playing = false;
  state.waiting.open();
  assert.equal(await first, null);
  assert.deepEqual(state.log, ['fetch']);
  state.playing = true;
  assert.equal((await state.area.begin(free))?.zone, HALL);
  assert.deepEqual(state.log, ['fetch', 'fetch', 'decode', 'raise']);
});

void test('actually entering the Hall takes priority even when background work is suspended', async (): Promise<void> => {
  const state: Visit = visit();
  state.playing = true;
  const first: Promise<RaisedView | null> = state.area.begin(free);
  state.playing = false;
  state.here = HALL;
  assert.equal((await state.area.take())?.zone, HALL);
  state.waiting.open();
  assert.equal(await first, null);
  assert.deepEqual(state.log, ['fetch', 'raise']);
});

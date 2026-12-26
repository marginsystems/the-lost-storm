import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { Content, ZoneDef } from '../sim/content/types.ts';
import { zoneOf } from '../test/support.ts';
import { CALM } from './hud/calm.ts';
import type { DrawMoment, MistCrossing } from './mist-crossing.ts';
import { createMistCrossing, CROSSING, mayDrawAhead } from './mist-crossing.ts';
import { QUALITY_TIERS } from './mobile/quality.ts';

const CONTENT: Content = loadContent();
const HALL: ZoneDef = zoneOf(CONTENT, 'hall_of_time');

interface Bench {
  readonly cross: MistCrossing;
  readonly log: string[];
}

interface BenchWork {
  readonly ahead?: () => ZoneDef | null;
  readonly prepare?: () => Promise<boolean>;
}

const done = (): Promise<boolean> => Promise.resolve(true);
const undone = (): Promise<boolean> => Promise.resolve(false);

function bench({ ahead = (): ZoneDef => HALL, prepare = done }: BenchWork): Bench {
  const log: string[] = [];
  const cross: MistCrossing = createMistCrossing({
    calm: (): Promise<void> => {
      log.push('calm');
      return Promise.resolve();
    },
    ahead,
    prepare: (zone: ZoneDef): Promise<boolean> => {
      log.push(`prepare ${zone.id}`);
      return prepare();
    },
    pause: (ms: number): Promise<void> => {
      log.push(`pause ${ms}`);
      return Promise.resolve();
    },
    warn: (text: string): void => void log.push(text),
  });
  return { cross, log };
}

interface Stance {
  readonly inMist: boolean;
  readonly drawsAheadWalking: boolean;
  readonly stillFor: number | null;
  readonly onTitle?: boolean;
  readonly waking?: boolean;
}

function moment({ inMist, drawsAheadWalking, stillFor, onTitle = false, waking = false }: Stance): DrawMoment {
  return { onTitle, inMist, waking, drawsAheadWalking, stoodStill: (ms: number): boolean => stillFor !== null && stillFor >= ms };
}

void test('a phone draws the next area ahead while the hero walks in the mist, and nowhere else', (): void => {
  const { drawsAheadWalking } = QUALITY_TIERS.mobile;
  assert.equal(mayDrawAhead(moment({ inMist: true, drawsAheadWalking, stillFor: null })), true);
  assert.equal(mayDrawAhead(moment({ inMist: false, drawsAheadWalking, stillFor: null })), false);
  assert.equal(mayDrawAhead(moment({ inMist: false, drawsAheadWalking, stillFor: CALM.stillMs - 1 })), false);
  assert.equal(mayDrawAhead(moment({ inMist: false, drawsAheadWalking, stillFor: CALM.stillMs })), true);
});

void test('nothing is drawn ahead on a phone while the hero wakes, with the camera close', (): void => {
  const { drawsAheadWalking } = QUALITY_TIERS.mobile;
  assert.equal(mayDrawAhead(moment({ inMist: true, drawsAheadWalking, stillFor: null, waking: true })), false);
  assert.equal(mayDrawAhead(moment({ inMist: true, drawsAheadWalking, stillFor: null, waking: true, onTitle: true })), true);
});

void test('a computer waits for the hero to stop in the mist, and for a longer rest elsewhere', (): void => {
  const { drawsAheadWalking } = QUALITY_TIERS.desktop;
  assert.equal(mayDrawAhead(moment({ inMist: true, drawsAheadWalking, stillFor: null })), false);
  assert.equal(mayDrawAhead(moment({ inMist: true, drawsAheadWalking, stillFor: 0 })), true);
  assert.equal(mayDrawAhead(moment({ inMist: false, drawsAheadWalking, stillFor: 0 })), false);
  assert.equal(mayDrawAhead(moment({ inMist: false, drawsAheadWalking, stillFor: null, onTitle: true })), true);
});

const ONCE: readonly string[] = ['calm', 'prepare hall_of_time'];
const PAUSE: string = `pause ${CROSSING.againMs}`;

void test('crossing the mist prepares the area past it, once', async (): Promise<void> => {
  const { cross, log } = bench({});
  await cross();
  assert.deepEqual(log, ONCE);
});

void test('with no area past the mist nothing is prepared', async (): Promise<void> => {
  const { cross, log } = bench({ ahead: (): null => null });
  await cross();
  assert.deepEqual(log, ['calm']);
});

void test('a second call while one crossing runs joins it, and a later one starts again', async (): Promise<void> => {
  const { cross, log } = bench({});
  await Promise.all([cross(), cross()]);
  assert.deepEqual(log, ONCE);
  await cross();
  assert.deepEqual(log, [...ONCE, ...ONCE]);
});

void test('an area that could not be prepared, or only for a mist that was rebuilt meanwhile, is tried again after a pause', async (): Promise<void> => {
  let tries: number = 0;
  const { cross, log } = bench({ prepare: (): Promise<boolean> => {
    tries += 1;
    return tries < 3 ? undone() : done();
  } });
  await cross();
  assert.deepEqual(log, [...ONCE, PAUSE, ...ONCE, PAUSE, ...ONCE]);
});

void test('a hero who left the mist during the pause is not prepared for, and one who stays is not tried for without end', async (): Promise<void> => {
  let inMist: boolean = true;
  const left: Bench = bench({ ahead: (): ZoneDef | null => (inMist ? HALL : null), prepare: (): Promise<boolean> => {
    inMist = false;
    return undone();
  } });
  await left.cross();
  assert.deepEqual(left.log, [...ONCE, PAUSE, 'calm']);
  const stays: Bench = bench({ prepare: undone });
  await stays.cross();
  assert.equal(stays.log.filter((what: string): boolean => what === 'prepare hall_of_time').length, CROSSING.tries);
});

void test('a preparation that breaks is told and tried again after a pause', async (): Promise<void> => {
  let tries: number = 0;
  const { cross, log } = bench({ prepare: (): Promise<boolean> => {
    tries += 1;
    return tries < 2 ? Promise.reject(new Error('lost')) : done();
  } });
  await cross();
  assert.deepEqual(log, [...ONCE, 'Preparing hall_of_time ahead failed: Error: lost', PAUSE, ...ONCE]);
});

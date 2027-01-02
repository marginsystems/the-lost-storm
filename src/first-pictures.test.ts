import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { Content } from '../sim/content/types.ts';
import { createFakeClock, createFakeTimers, settle } from '../test/backend-support.ts';
import type { FakeTimers } from '../test/backend-support.ts';
import { zoneOf } from '../test/support.ts';
import { firstPictures } from './first-pictures.ts';
import { zoneSurfaces } from './render/zone-assets.ts';

const CONTENT: Content = loadContent();
const WORLD = { content: CONTENT, zone: zoneOf(CONTENT, 'between') } as const;
const WAIT_MS: number = 12_000;
const NOTHING = (): void => undefined;

interface Opening {
  readonly timers: FakeTimers;
  readonly held: Promise<unknown>[];
  readonly asked: ReadonlySet<string>[];
  readonly open: () => boolean;
  readonly arrive: () => void;
}

function opening(hero: Promise<unknown>): Opening {
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const held: Promise<unknown>[] = [];
  const asked: ReadonlySet<string>[] = [];
  let arrive: () => void = NOTHING;
  let open: boolean = false;
  const pictures: Promise<boolean> = new Promise<boolean>((resolve: (whole: boolean) => void): void => {
    arrive = (): void => resolve(true);
  });
  const pictured: () => Promise<void> = firstPictures({
    after: hero,
    world: WORLD,
    waitMs: WAIT_MS,
    hold: (first: Promise<unknown>): void => void held.push(first),
    whole: (surfaces: ReadonlySet<string>): Promise<boolean> => {
      asked.push(surfaces);
      return pictures;
    },
    timers: timers.timers,
  });
  const openWhenPictured = async (): Promise<void> => {
    await pictured();
    open = true;
  };
  void openWhenPictured();
  return { timers, held, asked, open: (): boolean => open, arrive: (): void => arrive() };
}

void test('the pictures of the first area come after the hero', (): void => {
  const hero: Promise<void> = Promise.resolve();
  assert.deepEqual(opening(hero).held, [hero]);
});

void test('the game does not open before every picture of its area is there', async (): Promise<void> => {
  const { asked, open, arrive, timers } = opening(Promise.resolve());
  assert.deepEqual(asked, [zoneSurfaces(CONTENT, WORLD.zone)]);
  await timers.advance(WAIT_MS - 1);
  assert.equal(open(), false);
  arrive();
  await settle();
  assert.equal(open(), true);
});

void test('a picture that never comes does not keep the game shut', async (): Promise<void> => {
  const { open, timers } = opening(Promise.resolve());
  await timers.advance(WAIT_MS);
  assert.equal(open(), true);
});

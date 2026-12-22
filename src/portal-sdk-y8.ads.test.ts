import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers, settle } from '../test/backend-support.ts';
import type { FakeTimers } from '../test/backend-support.ts';
import { Y8_SDK, createY8Ads, readY8Sdk } from './portal-sdk-y8.ts';
import type { Y8AdRequest, Y8Ads, Y8Sdk } from './portal-sdk-y8.ts';

interface Tracked {
  done: boolean;
}

interface FakeAds {
  readonly ads: Y8Ads;
  readonly timers: FakeTimers;
  readonly requests: Y8AdRequest[];
  refocused: number;
  last(): Y8AdRequest;
}

function fakeAds(answer: () => unknown = (): unknown => undefined): FakeAds {
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const requests: Y8AdRequest[] = [];
  const fake: FakeAds = {
    timers,
    requests,
    refocused: 0,
    ads: createY8Ads({
      timers: timers.timers,
      refocus: (): void => {
        fake.refocused += 1;
      },
    }),
    last(): Y8AdRequest {
      const request: Y8AdRequest | undefined = requests.at(-1);
      if (request === undefined) throw new Error('no ad was asked for');
      return request;
    },
  };
  const page: unknown = { y8: { sdk: (): unknown => ({ init: (): void => undefined, showAd: (request: Y8AdRequest): unknown => (requests.push(request), answer()) }) } };
  const sdk: Y8Sdk | null = readY8Sdk(page);
  if (sdk === null) throw new Error('the fake SDK was not read');
  fake.ads.serve(sdk);
  return fake;
}

function track(work: Promise<void>): Tracked {
  const tracked: Tracked = { done: false };
  void work.then((): Tracked => {
    tracked.done = true;
    return tracked;
  });
  return tracked;
}

void test('an ad holds the game from its first frame until it closes, then gives the focus back', async (): Promise<void> => {
  const fake: FakeAds = fakeAds();
  const shown: Tracked = track(fake.ads.adBreak('start'));
  assert.equal(fake.last().type, 'start');
  assert.equal(fake.ads.showing(), false);
  fake.last().beforeAd();
  assert.equal(fake.ads.showing(), true);
  await fake.timers.advance(Y8_SDK.adBeginWaitMs * 2);
  await settle();
  assert.equal(shown.done, false);
  fake.last().afterAd();
  fake.last().adBreakDone();
  await settle();
  assert.equal(fake.ads.showing(), false);
  assert.equal(shown.done, true);
  assert.equal(fake.refocused, 1);
});

void test('a break with no ad to show lets the game go on at once and never holds it', async (): Promise<void> => {
  const fake: FakeAds = fakeAds();
  const shown: Tracked = track(fake.ads.adBreak('respawn'));
  assert.equal(fake.last().type, 'next');
  fake.last().adBreakDone();
  await settle();
  assert.equal(shown.done, true);
  assert.equal(fake.ads.showing(), false);
  assert.equal(fake.refocused, 0);
});

void test('a break nobody answers is given up after the wait, and an ad that comes late still holds and frees the game', async (): Promise<void> => {
  const fake: FakeAds = fakeAds();
  const shown: Tracked = track(fake.ads.adBreak('start'));
  await fake.timers.advance(Y8_SDK.adBeginWaitMs);
  await settle();
  assert.equal(shown.done, true);
  fake.last().beforeAd();
  assert.equal(fake.ads.showing(), true);
  fake.last().afterAd();
  assert.equal(fake.ads.showing(), false);
});

void test('an ad still open after the longest wait lets the break pass, and closing it later gives the focus back', async (): Promise<void> => {
  const fake: FakeAds = fakeAds();
  const shown: Tracked = track(fake.ads.adBreak('start'));
  fake.last().beforeAd();
  await fake.timers.advance(Y8_SDK.adLongestMs);
  await settle();
  assert.equal(shown.done, true);
  assert.equal(fake.ads.showing(), false);
  assert.equal(fake.refocused, 0);
  fake.last().afterAd();
  assert.equal(fake.refocused, 1);
});

void test('a rejected or throwing ad call lets the game go on', async (): Promise<void> => {
  const rejected: Tracked = track(fakeAds((): unknown => Promise.reject(new Error('Ads not initialized'))).ads.adBreak('start'));
  const thrown: Tracked = track(
    fakeAds((): never => {
      throw new Error('broken');
    }).ads.adBreak('start'),
  );
  await settle();
  assert.equal(rejected.done, true);
  assert.equal(thrown.done, true);
});

void test('with no SDK a break passes at once, and two breaks at the same time ask for one ad', async (): Promise<void> => {
  const none: Tracked = track(createY8Ads({ timers: createFakeTimers(createFakeClock()).timers, refocus: (): void => undefined }).adBreak('start'));
  await settle();
  assert.equal(none.done, true);
  const fake: FakeAds = fakeAds();
  const first: Promise<void> = fake.ads.adBreak('start');
  assert.equal(fake.ads.adBreak('respawn'), first);
  assert.equal(fake.requests.length, 1);
});

void test('a change of zone is not a button press, so it asks for no ad', async (): Promise<void> => {
  const fake: FakeAds = fakeAds();
  const travelled: Tracked = track(fake.ads.adBreak('travel'));
  await settle();
  assert.equal(travelled.done, true);
  assert.equal(fake.requests.length, 0);
});

void test('an ad that comes too late and runs out never frees the game under the ad after it', async (): Promise<void> => {
  const fake: FakeAds = fakeAds();
  void fake.ads.adBreak('start');
  const late: Y8AdRequest = fake.last();
  await fake.timers.advance(Y8_SDK.adBeginWaitMs);
  await settle();
  void fake.ads.adBreak('respawn');
  late.beforeAd();
  fake.last().beforeAd();
  late.adBreakDone();
  assert.equal(fake.ads.showing(), true);
  fake.last().afterAd();
  assert.equal(fake.ads.showing(), false);
});

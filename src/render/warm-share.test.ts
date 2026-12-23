import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WarmShare } from './warm-share.ts';
import { createWarmShare, WARM_SHARE } from './warm-share.ts';

function near(actual: number, wanted: number): void {
  assert.ok(Math.abs(actual - wanted) < 1e-9, `${actual} is not ${wanted}`);
}

void test('the parts of the work add up to the whole', (): void => {
  near(WARM_SHARE.shaders + WARM_SHARE.uploads + WARM_SHARE.looks, 1);
});

void test('every texture sent, shader built and material drawn moves the share by its part', (): void => {
  let built: number = 0;
  const warmed: WarmShare = createWarmShare({ uploads: 2, looks: (): number => 4, shaders: (): number => built });
  near(warmed.share(), 0);
  warmed.uploaded();
  near(warmed.share(), WARM_SHARE.uploads / 2);
  warmed.uploaded();
  built = 0.5;
  near(warmed.share(), WARM_SHARE.uploads + WARM_SHARE.shaders / 2);
  built = 1;
  warmed.looked(1);
  near(warmed.share(), WARM_SHARE.uploads + WARM_SHARE.shaders + WARM_SHARE.looks / 4);
  warmed.looked(3);
  near(warmed.share(), 1);
});

void test('a part with nothing to do gives its place to the others', (): void => {
  const warmed: WarmShare = createWarmShare({ uploads: 0, looks: (): number => 2, shaders: null });
  near(warmed.share(), 0);
  warmed.looked(1);
  near(warmed.share(), 0.5);
});

void test('with nothing left to do at all the share is whole', (): void => {
  near(createWarmShare({ uploads: 0, looks: (): number => 0, shaders: null }).share(), 1);
});

void test('a pass with nothing to draw follows its shaders alone', (): void => {
  let built: number = 0;
  const warmed: WarmShare = createWarmShare({ uploads: 0, looks: (): number => 0, shaders: (): number => built });
  near(warmed.share(), 0);
  built = 0.5;
  near(warmed.share(), 0.5);
});

void test('until every material has been asked for, those drawn already do not count, so the share never has to go back', (): void => {
  let total: number = Infinity;
  const warmed: WarmShare = createWarmShare({ uploads: 0, looks: (): number => total, shaders: null });
  warmed.looked(3);
  near(warmed.share(), 0);
  total = 6;
  near(warmed.share(), 0.5);
});

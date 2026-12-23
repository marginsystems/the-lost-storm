import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ROCK_SURFACE, ROCK_WEATHER } from './rock-weather.ts';

type Relief = Readonly<Record<'slope', number>>;
type Runs = Readonly<Record<'slope' | 'runFrom' | 'runTo', number>>;
type Yield = Readonly<Record<'yield', number>>;

void test('level bedding and upright rain runs take turns on a rock, so a wet highlight never shows them as a weave', (): void => {
  const lean: string = ROCK_SURFACE.slice(ROCK_SURFACE.indexOf('rockLean += rockSide'), ROCK_SURFACE.indexOf('vec3 rockN ='));
  assert.match(lean, /rockLayer\.a .*\( 1\.0 - [0-9.]+ \* rockRuns \)/);
  assert.match(lean, /rockRun\.b .*\* rockRuns \)/);
  assert.ok(ROCK_SURFACE.indexOf('float rockRuns =') < ROCK_SURFACE.indexOf('rockLean += rockSide'));
  const layer: Relief & Yield = ROCK_WEATHER.layer;
  const { slope, runFrom, runTo }: Runs = ROCK_WEATHER.crack;
  assert.ok(layer.yield >= 0.7 && layer.yield <= 1);
  assert.ok(slope < layer.slope / 2);
  assert.ok(runFrom > 0.4 && runTo > runFrom && runTo < 0.75);
});

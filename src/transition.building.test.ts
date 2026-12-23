import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BuiltZone, Veil, ZoneTransition } from './transition.ts';
import { createZoneTransition } from './transition.ts';

function settled(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
}

void test('a zone counts as building from the moment the veil covers the screen until the new zone stands', async (): Promise<void> => {
  const covers: (() => void)[] = [];
  const builds: ((zone: BuiltZone) => void)[] = [];
  const veil: Veil = {
    cover: (): Promise<void> =>
      new Promise<void>((resolve: () => void): void => {
        covers.push(resolve);
      }),
    hold: (): Promise<void> => Promise.resolve(),
    lift: (): Promise<void> => Promise.resolve(),
  };
  const transition: ZoneTransition = createZoneTransition({ veil, timers: { after: (): (() => void) => (): void => undefined }, now: (): number => 0, onError: (): void => undefined, onReport: (): void => undefined });
  assert.equal(transition.building, false);
  transition.begin(
    (): Promise<BuiltZone> =>
      new Promise<BuiltZone>((resolve: (zone: BuiltZone) => void): void => {
        builds.push(resolve);
      }),
    null,
    (): void => undefined,
  );
  await settled();
  assert.equal(transition.building, false);
  for (const cover of covers) cover();
  await settled();
  assert.equal(transition.building, true);
  assert.equal(transition.presenting, false);
  for (const build of builds) build({ ready: Promise.resolve() });
  await settled();
  assert.equal(transition.building, false);
  assert.equal(transition.presenting, true);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Veil } from '../transition.ts';
import type { WatchedVeil } from './watched-veil.ts';
import { watchVeil } from './watched-veil.ts';

interface Rig {
  readonly veil: WatchedVeil;
  readonly shut: () => void;
}

function rig(): Rig {
  const waiting: (() => void)[] = [];
  const inner: Veil = {
    cover: (): Promise<void> => new Promise<void>((resolve: () => void): void => void waiting.push(resolve)),
    progress: (): void => undefined,
    lift: (): Promise<void> => Promise.resolve(),
  };
  return { veil: watchVeil(inner), shut: (): void => waiting.shift()?.() };
}

void test('the storm counts as closed only once nothing shows through it, and open from the moment it starts to part', async (): Promise<void> => {
  const { veil, shut } = rig();
  const closing: Promise<void> = veil.cover(null);
  assert.equal(veil.closed, false);
  shut();
  await closing;
  assert.equal(veil.closed, true);
  const parting: Promise<void> = veil.lift();
  assert.equal(veil.closed, false);
  await parting;
  assert.equal(veil.closed, false);
});

void test('a storm that parts before it has closed never counts as closed afterwards', async (): Promise<void> => {
  const { veil, shut } = rig();
  const closing: Promise<void> = veil.cover(null);
  await veil.lift();
  shut();
  await closing;
  assert.equal(veil.closed, false);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settle } from '../../test/backend-support.ts';
import { createLobbyPreparation, type LobbyPreparation } from './lobby-preparation.ts';

void test('hovering at the title and entering share one warm-up for the same wardrobe and tier', async (): Promise<void> => {
  const stage: LobbyPreparation = createLobbyPreparation();
  let count: number = 0;
  const prepare = (): Promise<void> => {
    count += 1;
    return Promise.resolve();
  };
  const first: Promise<void> = stage.request('man', prepare);
  assert.equal(stage.request('man', prepare), first);
  await first;
  assert.equal(stage.request('man', prepare), first);
  await stage.request('mage', prepare);
  stage.release();
  assert.equal(stage.current, null);
  await stage.request('mage', prepare);
  assert.equal(count, 3);
});

function fail(): Promise<void> {
  return Promise.reject(new Error('unavailable'));
}

void test('failure allows another preparation while an older failure never invalidates a newer request', async (): Promise<void> => {
  const stage: LobbyPreparation = createLobbyPreparation();
  const first: Promise<void> = stage.request('man', fail);
  await first;
  assert.notEqual(stage.request('man', fail), first);
  const next: Promise<void> = stage.request('mage', (): Promise<void> => Promise.resolve());
  await next;
  assert.equal(stage.request('mage', fail), next);
});

void test('a stalled visit and its queued outfits cannot hold up a return to the lobby', async (): Promise<void> => {
  const stage: LobbyPreparation = createLobbyPreparation();
  const calls: string[] = [];
  let finish: (() => void) | undefined;
  const waiting: Promise<void> = new Promise<void>((resolve: () => void): void => {
    finish = resolve;
  });
  const first: Promise<void> = stage.request('man', (): Promise<void> => {
    calls.push('first');
    return waiting;
  });
  await settle();
  const queued: Promise<void> = stage.request('mage', (): Promise<void> => {
    calls.push('old');
    return Promise.resolve();
  });
  stage.release();
  const returned: Promise<void> = stage.request('mage', (): Promise<void> => {
    calls.push('returned');
    return Promise.resolve();
  });
  await settle();
  assert.deepEqual(calls, ['first', 'returned']);
  finish?.();
  await Promise.all([first, queued, returned]);
  assert.equal(stage.current, returned);
  assert.deepEqual(calls, ['first', 'returned']);
});

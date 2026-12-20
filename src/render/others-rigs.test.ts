import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { CharacterNeeds } from '../../sim/wear.ts';
import type { CharacterLibrary } from './character-loader.ts';
import { createRigRequests, dressedFor, needsOf, RIG_REQUESTS } from './others-rigs.ts';

const CONTENT: Content = loadContent();

function emptyLibrary(): CharacterLibrary {
  return { rigs: new Map(), wearables: new Map(), attachments: new Map() };
}

void test('needsOf asks for the rig and its look', (): void => {
  const dressed = dressedFor(CONTENT, null, {});
  const needs: CharacterNeeds = needsOf(CONTENT, dressed);
  assert.ok(needs.rigs.has(dressed.rig));
  assert.equal(needs.attachments.size, dressed.look.held.length);
  assert.equal(needs.wearables.size, new Set(dressed.look.wearables).size);
});

void test('a request loads once at a time and retries only after the delay', async (): Promise<void> => {
  const dressed = dressedFor(CONTENT, null, {});
  let now: number = 0;
  let calls: number = 0;
  const rigs = createRigRequests({
    content: CONTENT,
    library: emptyLibrary(),
    clock: (): number => now,
    load: (): Promise<void> => {
      calls += 1;
      return Promise.resolve();
    },
  });
  assert.equal(rigs.ready(dressed), null);
  rigs.request(dressed);
  rigs.request(dressed);
  assert.equal(calls, 1);
  await Promise.resolve();
  await Promise.resolve();
  rigs.request(dressed);
  assert.equal(calls, 1);
  now = RIG_REQUESTS.retryMs + 1;
  rigs.request(dressed);
  assert.equal(calls, 2);
});

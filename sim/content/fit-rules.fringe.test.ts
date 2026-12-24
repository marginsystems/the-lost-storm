import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import { fitProblems } from './fit-rules.ts';
import type { Content, WearableDef } from './types.ts';

const content: Content = loadContent();

void test('an open hood shows her fringe, and only something that covers hair may say so', (): void => {
  const hood: WearableDef = must(content.wearables.get('mage_wayfarer_hood'), 'mage_wayfarer_hood');
  assert.equal(hood.showsFringe, true);
  assert.deepEqual(hood.covers, ['hair']);
  const bare: WearableDef = { ...hood, id: 'bare_hood', covers: [] };
  assert.deepEqual(fitProblems({ ...content, wearables: new Map<string, WearableDef>([...content.wearables, [bare.id, bare]]) }), ['wearable bare_hood shows the fringe of hair it does not cover']);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import { readSave, toSave } from '../save.ts';
import { decodeExplored, encodeExplored, exploredSize } from './exploration.ts';

void test('a returning traveller keeps the old Hideout map and can explore the terrace extension', (): void => {
  const content = loadContent();
  const world = worldIn(content, content.world.town, 17);
  const before = new Uint8Array(56 * 44);
  before[20 * 56 + 11] = 1;
  before[36 * 56 + 42] = 1;
  const save = must(readSave(content, { ...toSave(world), explored: { [world.zone.id]: encodeExplored(before) } }), 'old save');
  const known = must(decodeExplored(save.explored[world.zone.id], exploredSize(world.zone)), 'expanded map');
  assert.deepEqual(known.slice(0, before.length), before);
  assert.ok(known.length > before.length);
  assert.ok(known.slice(before.length).every((cell: number): boolean => cell === 0));
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { inputContent, rig } from '../test/input-support.ts';
import type { Rig } from '../test/input-support.ts';
import { worldIn } from '../test/support.ts';

void test('Escape puts the open zone map away first, and only then opens the menu', (): void => {
  const setup: Rig = rig(worldIn(inputContent, 'hideout', 3));
  setup.map.open = true;
  setup.fire('keydown', { code: 'Escape' });
  assert.deepEqual(setup.map, { open: false, pauses: 0 });
  setup.fire('keydown', { code: 'Escape' });
  assert.deepEqual(setup.map, { open: false, pauses: 1 });
});

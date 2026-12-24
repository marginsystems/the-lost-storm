import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { World } from '../../sim/world/types.ts';
import { descentClearSubtitle } from './descent-status.ts';

const content = loadContent();

void test('the first clear that opens vows says so in the banner beside the new depth and the marks, and a later one does not', (): void => {
  const world: World = worldIn(content, content.world.town, 4);
  for (const [unlocked, marks] of [[61, 0], [61, 2], [null, 0], [null, 2]] as const) {
    const plain: string = descentClearSubtitle(world, 60, unlocked, marks);
    assert.doesNotMatch(plain, /vows/);
    assert.equal(descentClearSubtitle(world, 60, unlocked, marks, true), `${plain} · A new choice of vows at the Descent Table`);
  }
  assert.match(descentClearSubtitle(world, 60, 61, 2, true), /^Depth 61 unlocked \(Level \d+\) · \+2 Storm Marks · /);
});

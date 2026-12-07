import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import { MAGE_RIG } from '../sim/mage-looks.ts';
import { must } from '../test/support.ts';
import { CRAZYGAMES, GAMEPIX, shipsInPortal } from './portal.ts';

void test('the optional Mage model stays in the general portal build and out of the size-limited CrazyGames package', (): void => {
  const path: string = must(loadContent().rigs.get(MAGE_RIG), MAGE_RIG).url;
  assert.equal(shipsInPortal(path, CRAZYGAMES.leftOut, CRAZYGAMES.keptIn ?? []), false);
  assert.equal(shipsInPortal(path, GAMEPIX.leftOut), true);
});

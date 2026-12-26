import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorldEvent } from '../sim/world/types.ts';
import { changesSave, urgentEvents } from './save-events.ts';

void test('a buff that comes or goes asks for no save, since no save holds one, while a change of gear still asks for an urgent one', (): void => {
  const buffs: readonly WorldEvent[] = [{ type: 'powers_changed', hero: 1 }, { type: 'powers_changed', hero: 1 }];
  assert.equal(changesSave(buffs), false);
  assert.equal(urgentEvents(buffs), false);
  const geared: readonly WorldEvent[] = [...buffs, { type: 'character_changed' }];
  assert.equal(changesSave(geared), true);
  assert.equal(urgentEvents(geared), true);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ActionDef, ResolvedKeys } from './bindings.ts';
import { actionTable, resolveKeys } from './bindings.ts';

const TABLE: readonly ActionDef[] = actionTable([{ name: 'Cleave', bindings: ['mouse_left'] }], { flasks: 2, ladder: true });

void test('M opens the map of the zone the hero stands in, as Tab does', (): void => {
  const keys: ResolvedKeys = resolveKeys(TABLE, {});
  assert.equal(keys.actionOf('KeyM'), 'minimap');
  assert.equal(keys.actionOf('Tab'), 'minimap');
});

void test('the waypoint map keeps a key of its own', (): void => {
  const keys: ResolvedKeys = resolveKeys(TABLE, {});
  assert.equal(keys.actionOf('KeyU'), 'map');
  assert.deepEqual(keys.bindingsOf('map'), ['KeyU']);
});

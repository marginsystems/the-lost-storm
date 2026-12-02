import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readServerFrame } from './live-protocol.ts';
import type { ServerFrame } from './live-protocol.ts';

function welcome(value: Readonly<Record<string, unknown>>): ServerFrame | null {
  return readServerFrame(JSON.stringify({ type: 'welcome', you: 'c1', chat: [], party: 1, ...value }));
}

void test('a welcome offers the party finder only when the server names its version', (): void => {
  const offered: ServerFrame | null = welcome({ finder: 1 });
  assert.ok(offered?.type === 'welcome');
  assert.equal(offered.finder, true);
  for (const finder of [undefined, 2, '1', true]) {
    const other: ServerFrame | null = welcome({ finder });
    assert.ok(other?.type === 'welcome');
    assert.equal(other.finder, false, String(finder));
  }
});

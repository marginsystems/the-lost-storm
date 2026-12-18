import assert from 'node:assert/strict';
import { test } from 'node:test';
import harbour from '../../data/zones/wicks_harbour.json' with { type: 'json' };
import { zone } from './parse-world.ts';

void test('rim scenery preserves the indices of campaign and trail caches in portal saves', (): void => {
  const cache = { prop: 'cache_landing', x: 12, z: 12, y: 0, rotationDegrees: 0 };
  const original = harbour.props.filter((p): boolean => !('rim' in p));
  const before = zone({ ...harbour, props: [...original, cache, cache] }, harbour.id);
  const after = zone({ ...harbour, props: [...harbour.props, cache, { ...cache, prop: 'street_tree_near', rim: true }, cache] }, harbour.id);
  assert.deepEqual(after.props.slice(0, before.props.length), before.props);
  assert.equal(after.props.length, harbour.props.length + 3);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TagMeasure, TagSize, TagSizes } from './tag-sizes.ts';
import { createTagSizes } from './tag-sizes.ts';

interface FakeTag {
  width: number;
  height: number;
}

void test('observed positive sizes update the cache directly without forcing another synchronous measure', (): void => {
  const reads: FakeTag[] = [];
  const listeners: Map<FakeTag, (size?: TagSize) => void> = new Map<FakeTag, (size?: TagSize) => void>();
  const how: TagMeasure<FakeTag> = {
    measure(tag: FakeTag): TagSize {
      reads.push(tag);
      return { width: tag.width, height: tag.height };
    },
    watch(tag: FakeTag, changed: (size?: TagSize) => void): void {
      listeners.set(tag, changed);
    },
  };
  const sizes: TagSizes<FakeTag> = createTagSizes(how);
  const tag: FakeTag = { width: 100, height: 24 };
  assert.deepEqual(sizes.size(tag), { width: 100, height: 24 });
  assert.equal(reads.length, 1);

  listeners.get(tag)?.({ width: 144, height: 26 });
  assert.deepEqual(sizes.size(tag), { width: 144, height: 26 });
  assert.equal(reads.length, 1);

  tag.width = 160;
  tag.height = 26;
  listeners.get(tag)?.({ width: 0, height: 0 });
  assert.deepEqual(sizes.size(tag), { width: 160, height: 26 });
  assert.equal(reads.length, 2);
});

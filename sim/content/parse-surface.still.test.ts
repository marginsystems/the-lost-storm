import assert from 'node:assert/strict';
import { test } from 'node:test';
import { surface } from './parse-surface.ts';
import { ContentError } from './read.ts';

const PLAIN: Readonly<Record<string, unknown>> = { id: 'mere', color: 'textures/mere_color.webp', normal: null, orm: null, metres: 4, tint: '#ffffff', roughness: 0.6, metalness: 0, normalScale: 0.4, spill: 4 };

void test('a surface holds no still water unless it says so', (): void => {
  assert.equal(surface(PLAIN, 'surfaces[0]').still, false);
  assert.equal(surface({ ...PLAIN, still: true }, 'surfaces[0]').still, true);
});

void test('still water is yes or no', (): void => {
  assert.throws((): unknown => surface({ ...PLAIN, still: 'deep' }, 'surfaces[0]'), ContentError);
});

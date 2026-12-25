import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsedUrl } from './parsed-url.ts';

void test('an address is read into its parts, and text that is no address is null', (): void => {
  assert.equal(parsedUrl('https://claude.ai/chat?x=1')?.hostname, 'claude.ai');
  assert.equal(parsedUrl(''), null);
  assert.equal(parsedUrl('not a url'), null);
  assert.equal(parsedUrl('/play/'), null);
});

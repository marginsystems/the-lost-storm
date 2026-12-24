import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { KeyValueStore } from '../backend/backend.ts';
import { buildInviteUrl, captureInviteFromLocation, clearStoredInvite, INVITE_LINK, readStoredInvite, sanitizeInviteName } from './invite-link.ts';

function memoryStore(): KeyValueStore {
  const data: Map<string, string> = new Map<string, string>();
  return {
    read: (key: string): string | null => data.get(key) ?? null,
    write: (key: string, value: string): boolean => {
      data.set(key, value);
      return true;
    },
    remove: (key: string): void => void data.delete(key),
  };
}

void test('buildInviteUrl tags friend invites with the hero name and drops out in sealed builds', (): void => {
  assert.equal(buildInviteUrl(null, 'Wren'), null);
  assert.equal(buildInviteUrl('https://theloststorm.com', 'Wren'), 'https://theloststorm.com/play/?join=Wren&utm_source=friend');
  assert.equal(buildInviteUrl('https://theloststorm.com/', null), 'https://theloststorm.com/play/?utm_source=friend');
  assert.equal(buildInviteUrl('https://theloststorm.com', '  Ash Blade  '), 'https://theloststorm.com/play/?join=Ash+Blade&utm_source=friend');
});

void test('sanitizeInviteName strips control characters and rejects blank or overlong names', (): void => {
  assert.equal(sanitizeInviteName('  Wren\u0007 '), 'Wren');
  assert.equal(sanitizeInviteName('   '), null);
  assert.equal(sanitizeInviteName('a'.repeat(45)), null);
});

void test('captureInviteFromLocation saves a URL join parameter and falls back to stored state', (): void => {
  const store: KeyValueStore = memoryStore();
  assert.equal(captureInviteFromLocation('?join=Wren&utm_source=friend', store), 'Wren');
  assert.equal(readStoredInvite(store), 'Wren');
  assert.equal(captureInviteFromLocation('', store), 'Wren');
  assert.equal(captureInviteFromLocation('?join=', store), null);
  assert.equal(readStoredInvite(store), null);
  assert.equal(captureInviteFromLocation('?join=Wren', store), 'Wren');
  assert.equal(captureInviteFromLocation(`?join=${'a'.repeat(45)}`, store), null);
  assert.equal(readStoredInvite(store), null);
  clearStoredInvite(store);
  assert.equal(readStoredInvite(store), null);
  assert.equal(store.read(INVITE_LINK.storageKey), null);
});

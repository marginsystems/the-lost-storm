import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settle } from '../../test/backend-support.ts';
import type { BlockResult, BlocksResult } from '../backend/hideout-api.ts';
import type { OnlineResult, PrivacyResult } from '../backend/online-api.ts';
import type { SocialFlow, SocialState } from './social-flow.ts';
import { createSocialFlow } from './social-flow.ts';
import { SOCIAL } from './social-model.ts';

interface Rig {
  readonly flow: SocialFlow;
  readonly asked: string[];
  readonly shown: SocialState[];
  now: number;
  token: string | null;
  online: OnlineResult;
  privacy: PrivacyResult;
  saved: Promise<PrivacyResult>;
  unblock: BlockResult;
}

const EMPTY: OnlineResult = { kind: 'ok', list: { players: [], more: 0, visitors: 0 } };

function rig(): Rig {
  const asked: string[] = [];
  const shown: SocialState[] = [];
  const flow: SocialFlow = createSocialFlow({
    api: {
      online: (): Promise<OnlineResult> => {
        asked.push('online');
        return Promise.resolve(made.online);
      },
      privacy: (): Promise<PrivacyResult> => {
        asked.push('privacy');
        return Promise.resolve(made.privacy);
      },
      appearOffline: (_token: string, hidden: boolean): Promise<PrivacyResult> => {
        asked.push(`save:${String(hidden)}`);
        return made.saved;
      },
    },
    blocks: {
      blocks: (): Promise<BlocksResult> => Promise.resolve({ kind: 'ok', names: ['Cy', 'Dee'] }),
      unblock: (): Promise<BlockResult> => Promise.resolve(made.unblock),
    },
    token: (): string | null => made.token,
    now: (): number => made.now,
    signal: (): AbortSignal => new AbortController().signal,
    unblocked: (result: BlockResult, name: string): string => `${result.kind} ${name}`,
  });
  const made: Rig = { flow, asked, shown, now: 0, token: 'tok', online: EMPTY, privacy: { kind: 'ok', appearOffline: false }, saved: Promise.resolve({ kind: 'ok', appearOffline: true }), unblock: { kind: 'ok', blocked: false } };
  flow.subscribe((state: SocialState): void => void shown.push(state));
  return made;
}

void test('nothing is asked before play or without a token, then the list comes on its own pace', async (): Promise<void> => {
  const r: Rig = rig();
  r.flow.frame(false, false);
  r.token = null;
  r.flow.frame(true, false);
  assert.deepEqual(r.asked, []);
  r.token = 'tok';
  r.flow.frame(true, false);
  r.flow.frame(true, false);
  assert.deepEqual(r.asked, ['online', 'privacy']);
  await settle();
  assert.equal(r.flow.state().appearOffline, false);
  assert.deepEqual(r.flow.state().blocked, ['Cy', 'Dee']);
  r.now = SOCIAL.openEveryMs;
  r.flow.frame(true, false);
  assert.equal(r.asked.length, 2);
  r.flow.frame(true, true);
  assert.equal(r.asked.length, 3);
});

void test('an old server is asked once and never again', async (): Promise<void> => {
  const r: Rig = rig();
  r.online = { kind: 'unsupported' };
  r.privacy = { kind: 'unsupported' };
  r.flow.frame(true, false);
  await settle();
  assert.deepEqual([r.flow.state().onlineAvailable, r.flow.state().privacyAvailable], [false, false]);
  r.now = SOCIAL.playEveryMs * 5;
  r.flow.frame(true, true);
  r.flow.setAppearOffline(true);
  await settle();
  assert.deepEqual(r.asked, ['online', 'privacy']);
});

void test('a failed list keeps the last one it had', async (): Promise<void> => {
  const r: Rig = rig();
  r.flow.refresh();
  await settle();
  r.online = { kind: 'failed' };
  r.flow.refresh();
  await settle();
  assert.equal(r.flow.state().onlineFailed, true);
  assert.notEqual(r.flow.state().online, null);
});

void test('the switch moves at once, then the list is asked for again', async (): Promise<void> => {
  const r: Rig = rig();
  r.flow.setAppearOffline(true);
  assert.equal(r.flow.state().appearOffline, true);
  await settle();
  assert.deepEqual(r.asked, ['save:true', 'online']);
  assert.equal(r.flow.state().privacyFailed, false);
});

void test('a setting the server did not take goes back and says so', async (): Promise<void> => {
  const r: Rig = rig();
  r.flow.readPrivacy();
  await settle();
  r.saved = Promise.resolve({ kind: 'failed' });
  r.flow.setAppearOffline(true);
  await settle();
  assert.deepEqual([r.flow.state().appearOffline, r.flow.state().privacyFailed], [false, true]);
});

void test('an answer read before a change does not undo the change', async (): Promise<void> => {
  const r: Rig = rig();
  r.flow.readPrivacy();
  r.flow.setAppearOffline(true);
  await settle();
  assert.equal(r.flow.state().appearOffline, true);
});

void test('unblocking takes the name off the list only when the server did it', async (): Promise<void> => {
  const r: Rig = rig();
  r.flow.readPrivacy();
  await settle();
  r.unblock = { kind: 'failed' };
  r.flow.unblock('Cy');
  await settle();
  assert.deepEqual([r.flow.state().blocked, r.flow.state().blockNote], [['Cy', 'Dee'], 'failed Cy']);
  r.unblock = { kind: 'ok', blocked: false };
  r.flow.unblock('Cy');
  await settle();
  assert.deepEqual([r.flow.state().blocked, r.flow.state().blockNote], [['Dee'], 'ok Cy']);
  r.flow.readPrivacy();
  assert.equal(r.flow.state().blockNote, '');
});

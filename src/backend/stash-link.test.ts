import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { toSave } from '../../sim/save.ts';
import type { SaveData } from '../../sim/save.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { CloudStash } from './api.ts';
import type { DeviceStash, StashOwner, StashRecord } from './shared-stash.ts';
import { createStashLink } from './stash-link.ts';

const CONTENT: Content = loadContent();

function freshSave(): SaveData {
  return toSave(createWorld(CONTENT, { seed: 0, save: null }));
}

interface Calls {
  readonly names: string[];
}

function fakeDevice(record: StashRecord | null, calls: Calls): DeviceStash {
  return {
    read: (): StashRecord | null => record,
    gathered: (): [] => [],
    gatheredGold: (): number => 0,
    keep: (): boolean => {
      calls.names.push('keep');
      return true;
    },
    adopt: (): void => {
      calls.names.push('adopt');
    },
    agree: (): void => {
      calls.names.push('agree');
    },
    sending: (owner: StashOwner): void => {
      calls.names.push(`sending:${owner.account}`);
    },
    answered: (): void => {
      calls.names.push('answered');
    },
    rebase: (): boolean => {
      calls.names.push('rebase');
      return false;
    },
  };
}

const CLOUD: CloudStash = { items: [], gold: 7, revision: 3 };

void test('without a device stash nothing is shared and every call is inert', (): void => {
  const link = createStashLink({ content: CONTENT, shared: undefined });
  const save: SaveData = freshSave();
  link.join('acct', CLOUD, 1);
  assert.equal(link.items(), null);
  assert.equal(link.gold(), null);
  assert.equal(link.withGold(save), save);
  assert.equal(link.withShared(save), save);
  assert.deepEqual(link.outgoing(save), { owner: null, base: null, withGold: false });
  assert.equal(link.keep(save), true);
  assert.equal(link.rebased(save, CLOUD, true), false);
});

void test('joining a cloud stash makes sends carry the owner and the base revision', (): void => {
  const calls: Calls = { names: [] };
  const link = createStashLink({ content: CONTENT, shared: fakeDevice(null, calls) });
  const save: SaveData = freshSave();
  link.join('acct', CLOUD, 4);
  assert.equal(link.gold(), 7);
  const sent = link.outgoing(save);
  assert.deepEqual(sent.owner, { account: 'acct', epoch: 4 });
  assert.equal(sent.withGold, true);
  assert.ok(calls.names.includes('sending:acct'));
  link.answered(sent, { kind: 'retry', afterMs: null }, save);
  assert.equal(calls.names.includes('answered'), false);
});

void test('abandoning the stash tells the device and stops sharing', (): void => {
  const calls: Calls = { names: [] };
  const link = createStashLink({ content: CONTENT, shared: fakeDevice(null, calls) });
  link.join('acct', CLOUD, 4);
  calls.names.length = 0;
  assert.equal(link.rebased(freshSave(), CLOUD, false), false);
  assert.equal(calls.names.length, 0);
  link.abandon(CLOUD);
  assert.deepEqual(calls.names, ['adopt', 'answered']);
  assert.equal(link.outgoing(freshSave()).owner, null);
});

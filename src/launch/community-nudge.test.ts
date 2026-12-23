import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { KeyValueStore } from '../backend/backend.ts';
import type { NudgeState } from './community-nudge.ts';
import { COMMUNITY_NUDGE, discordLinkOf, dismissNudge, eligibleNudge, IDLE_NUDGE, readSeenNudges, stepNudge, writeSeenNudges } from './community-nudge.ts';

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

void test('community nudges wait for calm play at milestone moments and never repeat once seen', (): void => {
  assert.equal(eligibleNudge({ zone: 'hall_of_time', level: 1, endedActs: 0 }, []), null);
  assert.equal(eligibleNudge({ zone: 'hideout', level: COMMUNITY_NUDGE.hideoutMinLevel - 1, endedActs: 0 }, []), null);
  assert.equal(eligibleNudge({ zone: 'hideout', level: COMMUNITY_NUDGE.hideoutMinLevel, endedActs: 0 }, []), 'hideout');
  assert.equal(eligibleNudge({ zone: 'hideout', level: 10, endedActs: 1 }, []), 'act_clear');

  let state: NudgeState = IDLE_NUDGE;
  state = stepNudge(state, { zone: 'hideout', level: COMMUNITY_NUDGE.hideoutMinLevel, endedActs: 0, onScreen: true, calm: false, dt: 1 });
  assert.equal(state.active, null);
  state = stepNudge(state, { zone: 'hideout', level: COMMUNITY_NUDGE.hideoutMinLevel, endedActs: 0, onScreen: true, calm: true, dt: 1 });
  assert.equal(state.active, null);
  state = stepNudge(state, { zone: 'hideout', level: COMMUNITY_NUDGE.hideoutMinLevel, endedActs: 0, onScreen: true, calm: true, dt: COMMUNITY_NUDGE.calmDelay });
  assert.equal(state.active, 'hideout');
  assert.deepEqual(state.seen, ['hideout']);

  state = dismissNudge(state);
  assert.equal(state.active, null);
  state = stepNudge(state, { zone: 'hideout', level: COMMUNITY_NUDGE.hideoutMinLevel, endedActs: 0, onScreen: true, calm: true, dt: COMMUNITY_NUDGE.calmDelay + 1 });
  assert.equal(state.active, null);

  const store: KeyValueStore = memoryStore();
  writeSeenNudges(store, state.seen);
  assert.deepEqual(readSeenNudges(store), ['hideout']);
  assert.equal(discordLinkOf([{ id: 'github', label: 'GitHub', href: 'https://github.com/a/b' }, { id: 'discord', label: 'Discord', href: 'https://discord.gg/abc' }]), 'https://discord.gg/abc');
  assert.equal(discordLinkOf([]), null);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shapeArena } from '../test/shape-support.ts';
import type { CharacterNeeds } from '../sim/wear.ts';
import type { WorldEvent } from '../sim/world/types.ts';
import { companyWearListener } from './play-events.ts';

const ARRIVED: WorldEvent = { type: 'zone_changed', from: 'hideout', to: 'hall_of_time' };

function asked(bar: readonly string[], events: readonly WorldEvent[]): CharacterNeeds[] {
  const loads: CharacterNeeds[] = [];
  const load = (needs: CharacterNeeds): Promise<void> => {
    loads.push(needs);
    return Promise.resolve();
  };
  companyWearListener(shapeArena([...bar]), load, (text: string): void => assert.fail(text))(events);
  return loads;
}

void test('the gear of Echoes on the bar is loaded on arrival, before anyone calls them', (): void => {
  const [needs, ...others]: readonly CharacterNeeds[] = asked(['echo_company'], [ARRIVED]);
  assert.ok(needs !== undefined && needs.rigs.size > 0 && needs.wearables.size > 0 && needs.attachments.size > 0);
  assert.equal(others.length, 0);
});

void test('nothing is loaded for a hero without Echoes, or when nothing they wear could have changed', (): void => {
  assert.deepEqual(asked(['cleave'], [ARRIVED]), []);
  assert.deepEqual(asked(['echo_company'], []), []);
});

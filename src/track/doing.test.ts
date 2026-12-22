import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PlayerEventBody } from '../backend/api.ts';
import { createDoing, DOING } from './doing.ts';
import type { Doing } from './doing.ts';

const PANEL: PlayerEventBody = { kind: 'panel', at: 0, zone: 'hideout', fields: { panel: 'inventory' } };
const BOSS: PlayerEventBody = { kind: 'boss', at: 0, zone: 'hideout', fields: { monster: 'warden' } };

void test('what just happened is named, then the open panel, then nothing', (): void => {
  const doing: Doing = createDoing();
  assert.equal(doing.during(0), '');
  doing.noted([PANEL], 1000);
  doing.opened(['inventory']);
  assert.equal(doing.during(1000 + DOING.leadMs), 'panel inventory');
  assert.equal(doing.during(1001 + DOING.leadMs), 'in inventory');
  doing.noted([PANEL, BOSS], 9000);
  assert.equal(doing.during(8900), 'boss');
  doing.noted([], 20_000);
  doing.opened([]);
  assert.equal(doing.during(20_000), '');
});

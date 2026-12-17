import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ZoneNpc } from '../content/types.ts';
import { NPC_SPOTS, onePerSpot } from './npc-spots.ts';

function placed(npc: string, x: number): ZoneNpc {
  return { npc, x, z: 21, facingDegrees: 0, when: [], leave: 0 };
}

void test('on one spot only the first placement listed stands, and placements apart all stand', (): void => {
  const returned: ZoneNpc = placed('warden_returned', 18.5);
  const guide: ZoneNpc = placed('warden_guide', 18.5);
  const carpenter: ZoneNpc = placed('camp_carpenter', 18.5 + NPC_SPOTS.apart);
  assert.deepEqual(onePerSpot([returned, guide, carpenter]), [returned, carpenter]);
  assert.deepEqual(onePerSpot([guide, returned]), [guide]);
  assert.deepEqual(onePerSpot([]), []);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { spawnNpcs } from './dialogue.ts';
import type { NpcState, World } from './types.ts';

const content: Content = loadContent();
const WARDENS: ReadonlySet<string> = new Set<string>(['warden_guide', 'warden_returned']);

function wardensWith(flags: Readonly<Record<string, string>>): readonly string[] {
  const world: World = worldIn(content, content.world.town, 3);
  for (const [name, value] of Object.entries(flags)) world.player.flags[name] = value;
  spawnNpcs(world);
  return world.npcs.map((npc: NpcState): string => npc.def.id).filter((id: string): boolean => WARDENS.has(id));
}

void test('the Hideout fire holds one Warden at a time, and the guide stays until his lesson is given', (): void => {
  const lesson: Readonly<Record<string, string>> = { fire_lesson: 'given' };
  const back: Readonly<Record<string, string>> = { warden_ahead: 'ahead', warden_fell: 'fell', warden_returned: 'returned', seeker_defeated: 'defeated' };
  assert.deepEqual(wardensWith({}), ['warden_guide']);
  assert.deepEqual(wardensWith({ ...lesson, seeker_defeated: 'defeated' }), ['warden_guide']);
  assert.deepEqual(wardensWith({ ...lesson, warden_returned: 'returned' }), ['warden_guide']);
  assert.deepEqual(wardensWith({ ...lesson, warden_ahead: 'ahead' }), []);
  assert.deepEqual(wardensWith({ ...lesson, warden_ahead: 'ahead', warden_fell: 'fell', warden_returned: 'returned' }), []);
  assert.deepEqual(wardensWith({ ...lesson, ...back }), ['warden_returned']);
  assert.deepEqual(wardensWith({ ...lesson, warden_returned: 'returned', seeker_defeated: 'defeated' }), ['warden_returned']);
  assert.deepEqual(wardensWith(back), ['warden_guide']);
  assert.deepEqual(wardensWith({ warden_ahead: 'ahead' }), ['warden_guide']);
});

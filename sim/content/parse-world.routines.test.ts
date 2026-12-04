import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, zoneOf } from '../../test/support.ts';
import { loadContent } from './content.ts';
import { zoneNpcProblems } from './parse-world.ts';
import type { Content, NpcRoutine, NpcStop, ZoneDef, ZoneNpc } from './types.ts';

void test('an NPC routine only accepts clips defined by the resident’s rig', (): void => {
  const content: Content = loadContent();
  const town: ZoneDef = zoneOf(content, 'hideout');
  const carpenter: ZoneNpc = must(town.npcs.find((resident: ZoneNpc): boolean => resident.npc === 'camp_carpenter'), 'carpenter');
  const routine: NpcRoutine = must(carpenter.routine, 'routine');
  const stop: NpcStop = must(routine.stops[0], 'work stop');
  const flags: ReadonlySet<string> = new Set<string>();
  assert.deepEqual(zoneNpcProblems(content, flags, { ...town, npcs: [carpenter] }), []);
  const wrong: ZoneNpc = { ...carpenter, routine: { ...routine, idle: 'toString', stops: [{ ...stop, action: 'constructor' }] } };
  assert.deepEqual(zoneNpcProblems(content, flags, { ...town, npcs: [wrong] }), [
    'zone hideout npc camp_carpenter uses unknown routine action toString',
    'zone hideout npc camp_carpenter uses unknown routine action constructor',
  ]);
});

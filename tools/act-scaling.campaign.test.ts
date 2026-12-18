import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { xpToNextLevel } from '../sim/progression.ts';
import type { XpResult } from '../sim/progression.ts';
import { clearZone } from './act-scaling.ts';
import { CONTENT } from './simulate-run.ts';

interface Act {
  readonly name: string;
  readonly zones: readonly string[];
}

const ACTS: readonly Act[] = [
  { name: 'Act I', zones: ['hall_of_time', 'under_hall', 'under_hall_2', 'under_hall_3', 'lava_depths', 'lava_depths_2', 'lava_depths_3', 'ledger_hall', 'ledger_hall_2', 'ledger_hall_3', 'ledger_court'] },
  { name: 'Act II', zones: ['still_reach', 'still_reach_2', 'still_reach_3', 'still_heart', 'mended_ways', 'mended_ways_2', 'mended_ways_3', 'mender_loom', 'storm_rim', 'storm_rim_2', 'storm_eye', 'the_search'] },
  { name: 'Act III', zones: ['lampbreak_road', 'sluice_yard', 'holding_vault', 'crossing_works', 'the_threshold'] },
  { name: 'Act IV', zones: ['open_crossing', 'bleeding_street', 'wicks_harbour', 'torn_hearth', 'threads_seam', 'first_margin', 'reeves_archive', 'dam_of_hours', 'the_first_book'] },
];

const WALK = {
  behind: 5,
  ahead: 2,
  endgame: 15,
} as const;

interface ActEnd {
  readonly name: string;
  readonly reached: number;
  readonly zoneLevel: number;
}

function walk(): ActEnd[] {
  let state: XpResult = { level: 1, xp: 0, levelsGained: 0 };
  const ends: ActEnd[] = [];
  for (const act of ACTS) {
    for (const id of act.zones) state = clearZone(CONTENT, must(CONTENT.zones.get(id), id), state.level, state.xp);
    const last: string = must(act.zones[act.zones.length - 1], `${act.name} last zone`);
    ends.push({ name: act.name, reached: state.level + state.xp / xpToNextLevel(CONTENT.player.xp, state.level), zoneLevel: must(CONTENT.zones.get(last), last).level });
  }
  return ends;
}

const ENDS: readonly ActEnd[] = walk();

void test('one clear of every map ends each act near the level of its last zone', (): void => {
  for (const end of ENDS) {
    assert.ok(end.reached >= end.zoneLevel - WALK.behind, `${end.name} ends at ${end.reached.toFixed(1)}, below its zone level ${end.zoneLevel}`);
    assert.ok(end.reached <= end.zoneLevel + WALK.ahead, `${end.name} ends at ${end.reached.toFixed(1)}, above its zone level ${end.zoneLevel}`);
  }
});

void test('the campaign leaves a long climb to the level cap for the endgame', (): void => {
  const last: ActEnd = must(ENDS[ENDS.length - 1], 'the last act');
  assert.ok(CONTENT.player.xp.maxLevel - last.reached >= WALK.endgame, `the campaign ends at ${last.reached.toFixed(1)}`);
});

void test('every campaign zone is walked in an order whose zone levels never fall', (): void => {
  const levels: number[] = ACTS.flatMap((act: Act): number[] => act.zones.map((id: string): number => must(CONTENT.zones.get(id), id).level));
  for (let at: number = 1; at < levels.length; at += 1) assert.ok((levels[at] ?? 0) >= (levels[at - 1] ?? 0), `zone ${at} drops to ${levels[at] ?? 0}`);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STAIR_CONTENT } from '../../test/stair-support.ts';
import { worldIn } from '../../test/support.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { createHudEvents } from './hud-events.ts';
import { depthRoman } from './run-table-model.ts';

const quiet = (): void => {};

function said(event: WorldEvent, longest: World['run']['longest']): readonly string[] {
  const lines: string[] = [];
  const world: World = worldIn(STAIR_CONTENT, STAIR_CONTENT.world.town, 1);
  if (longest !== undefined) world.run.longest = longest;
  createHudEvents({
    api: { touch: false, world },
    banners: { show: (title: string, subtitle: string | null): void => void lines.push(`${title} | ${subtitle ?? ''}`), passing: quiet },
    notices: { show: quiet, say: (text: string): void => void lines.push(text) },
    globes: { flashLife: quiet, mendLife: quiet },
    tailwind: { spent: quiet },
    fps: { recordDamage: quiet, resetDps: quiet },
    skillBar: { press: quiet, learned: quiet },
    flasks: { refused: quiet },
    xp: { gained: quiet },
    progress: { xp: quiet, level: quiet, more: quiet },
    quests: { handle: quiet },
    dialogue: { show: quiet },
    barks: { say: quiet, clear: quiet },
    bagFull: { show: quiet },
    hints: { teaches: (): boolean => false, teachesSkill: (): boolean => false },
    overlays: { send: (): 'shown' => 'shown' },
    now: (): number => 0,
    keyOf: (action: string): string => action,
    refreshOpen: quiet,
    acknowledgeBag: quiet,
    closeDialogue: quiet,
    forgetMap: quiet,
  }).handle([event]);
  return lines;
}

void test('a longer row than ever is named once it is more than one Warden, and any other open stair leaves the banner to the clear', (): void => {
  const opened = { type: 'stair_opened', zone: 'storm_rim', depth: 70, row: 3, record: true } as const;
  const longest = { row: 3, depth: 65 } as const;
  assert.deepEqual(said(opened, longest), [`NEW RECORD | Longest row: 3 Wardens, down to Depth ${depthRoman(65)}`]);
  assert.deepEqual(said({ ...opened, record: false }, longest), []);
  assert.deepEqual(said({ ...opened, row: 1 }, { row: 1, depth: 65 }), []);
});

void test('a won hoard is announced with what is in it, and a lost one with why', (): void => {
  assert.deepEqual(said({ type: 'hoard_won', row: 3, gold: 900, items: 7 }, undefined), ['HOARD WON | 7 items and 900 gold']);
  assert.deepEqual(said({ type: 'hoard_lost', row: 3, why: 'fell' }, undefined), ['You fell. The hoard is lost.']);
  assert.deepEqual(said({ type: 'hoard_lost', row: 3, why: 'late' }, undefined), ['The clock ran out. The hoard is lost.']);
});

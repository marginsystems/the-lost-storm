import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import type { MomentEcho } from './moment-types.ts';
import type { Content, WearableDef } from './types.ts';

const content: Content = loadContent();

function regionsOf(wear: readonly string[]): readonly string[] {
  return wear.map((id: string): WearableDef | undefined => content.wearables.get(id)).map((worn: WearableDef | undefined): string => worn?.region ?? '');
}

void test('nobody in a storm echo is bald: every human in one wears hair or a hood', (): void => {
  for (const moment of content.moments.defs.values()) {
    moment.echoes.forEach(({ look, monster }: MomentEcho): void => {
      if (look === null || !look.rig.startsWith('human_')) return;
      const regions: readonly string[] = regionsOf(look.wear);
      assert.ok(regions.includes('hair') || regions.includes('head'), `${moment.id} ${monster}`);
    });
  }
});

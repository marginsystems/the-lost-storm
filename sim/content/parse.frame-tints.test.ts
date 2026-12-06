import assert from 'node:assert/strict';
import { test } from 'node:test';
import wearables from '../../data/wearables.json' with { type: 'json' };
import { must } from '../../test/support.ts';
import { RAW_CONTENT } from './content.ts';
import { contentProblems, parseContent } from './parse.ts';
import type { Content } from './types.ts';

type RawWearable = (typeof wearables)[number];

function withFrameTints(pieceTintsByFrame: unknown): Content {
  const coat: RawWearable = must(wearables.find((entry: RawWearable): boolean => entry.id === 'traveller_coat'), 'Traveller coat');
  const changed: unknown = { ...coat, pieceTintsByFrame };
  return parseContent({ ...RAW_CONTENT, wearables: wearables.map((entry: RawWearable): unknown => entry === coat ? changed : entry) });
}

void test('frame piece tints require hex colors, a known frame and a selected piece', (): void => {
  assert.throws((): Content => withFrameTints({ woman: { Traveller_Body: 'russet' } }), /pieceTintsByFrame\.woman\.Traveller_Body: expected a #rrggbb colour/);
  const problems: string[] = contentProblems(withFrameTints({ women: { Traveller_Body: '#f478ad' }, woman: { Traveller_Typo: '#f478ad' } }));
  assert.ok(problems.includes('wearable traveller_coat tints unknown frame women'));
  assert.ok(problems.includes('wearable traveller_coat tints unselected piece Traveller_Typo on frame woman'));
});

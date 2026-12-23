import { test } from 'node:test';
import assert from 'node:assert/strict';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import { MAGE_RIG } from './mage-looks.ts';

void test('the Mage has a long outfit for every kind of armour, and her first ones stay short', (): void => {
  const content = loadContent();
  const outlines: Map<string, Set<string>> = new Map<string, Set<string>>();
  const levels: { readonly long: number[]; readonly short: number[] } = { long: [], short: [] };
  for (const item of content.itemBases.values()) {
    if (item.slot !== 'chest' || item.material === null) continue;
    const drape: string | undefined = item.wearByRig?.get(MAGE_RIG)?.[1];
    (drape === undefined ? levels.short : levels.long).push(item.minLevel);
    if (drape === undefined) continue;
    const known: Set<string> = outlines.get(item.material) ?? new Set<string>();
    outlines.set(item.material, known);
    for (const piece of must(content.wearables.get(drape), drape).pieces) known.add(piece);
  }
  assert.deepEqual(new Set(outlines.keys()), new Set(['leather', 'cloth', 'mail', 'plate']));
  const pieces: string[] = [];
  for (const known of outlines.values()) pieces.push(...known);
  assert.equal(new Set(pieces).size, pieces.length, 'two kinds of armour share an outline');
  assert.ok(Math.min(...levels.short) < Math.min(...levels.long));
});

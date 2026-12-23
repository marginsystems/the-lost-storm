import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BodyMaterial } from '../../sim/content/types.ts';
import { HIT_BURST } from './hit-burst.ts';
import type { Shed } from './hit-matter.ts';
import { HIT_LOOKS } from './hit-matter.ts';

function solids(material: BodyMaterial): readonly Shed[] {
  return HIT_LOOKS[material].filter((look: Shed): boolean => look.kind === 'streak' && look.cover > 0);
}

void test('blood flies as drops, and what breaks off armour, shell and bone flies as chips', (): void => {
  for (const look of [...solids('flesh'), ...solids('hide')]) assert.ok(look.stretch > HIT_BURST.chipStretch);
  for (const material of ['armour', 'bone'] as const) for (const look of solids(material)) assert.ok(look.stretch <= HIT_BURST.chipStretch, material);
  const shell: readonly boolean[] = solids('chitin').map((look: Shed): boolean => look.stretch > HIT_BURST.chipStretch);
  assert.equal(new Set(shell).size, 2);
});

void test('sparks are drawn as drops of light too, with a fine tail and a round head', (): void => {
  for (const looks of Object.values(HIT_LOOKS)) {
    for (const look of looks) if (look.kind === 'streak' && look.cover === 0) assert.ok(look.stretch > HIT_BURST.chipStretch);
  }
});

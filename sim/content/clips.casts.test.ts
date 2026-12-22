import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { MAGE_RIG } from '../mage-looks.ts';
import { loadContent } from './content.ts';
import type { RigActionClip, RigDef } from './types.ts';

const SPELL_MOTIONS: number = 6;
const RELEASE: number = 0.3;

const mage: RigDef = must(loadContent().rigs.get(MAGE_RIG), 'mage');

function spells(): [string, RigActionClip][] {
  return Object.entries(mage.clips.actions).filter(([name]: [string, RigActionClip]): boolean => name === 'cast' || (name.startsWith('cast_') && !name.startsWith('cast_dodge')));
}

void test('the mage casts with her hand: no spell borrows one of her weapon swings', (): void => {
  const swings: Set<string> = new Set(['attack', 'attack_b', 'attack_c', 'sweep', 'slam'].map((name: string): string => must(mage.clips.actions[name], name).clip));
  for (const [name, action] of spells()) {
    assert.ok(!swings.has(action.clip), `${name} plays the swing ${action.clip}`);
    assert.equal(action.impactFraction, RELEASE, name);
  }
  assert.equal(new Set(spells().map(([, action]: [string, RigActionClip]): string => action.clip)).size, SPELL_MOTIONS);
});

void test('with a crossbow in her hands every spell keeps the crossbow cast', (): void => {
  const adapted: Readonly<Record<string, string>> = must(mage.clips.stances['crossbow']?.actionClipOverrides, 'crossbow casts');
  for (const [name, action] of spells()) assert.equal(adapted[action.clip], 'mage_crossbow_cast', name);
});

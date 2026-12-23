import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { touchButtons } from './touch-map.ts';
import type { SkillBarEntry, TouchButton } from './touch-map.ts';

const content: Content = loadContent();

void test('the roll sits beside the attack on a phone, and the other skills keep their order after it', (): void => {
  const bar: SkillBarEntry[] = content.player.skillBar.map((entry: { readonly bindings: readonly string[] }): SkillBarEntry => ({ bindings: entry.bindings, filled: true }));
  const roll: number = content.player.skillBar.findIndex((entry: { readonly bindings: readonly string[] }): boolean => entry.bindings.includes('Space'));
  const slots: number[] = touchButtons(bar, 'mouse_left', []).map((button: TouchButton): number => button.slot);
  assert.equal(slots[1], roll);
  const rest: number[] = slots.slice(2);
  assert.deepEqual(rest, rest.toSorted((a: number, b: number): number => a - b));
});

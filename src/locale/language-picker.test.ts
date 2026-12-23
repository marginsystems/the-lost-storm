import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jumpTo } from '../hud/dropdown.ts';
import type { DropdownChoice } from '../hud/dropdown.ts';
import { languageChoices } from './language-picker.ts';
import { LOCALES } from './locales.ts';

const labels = (spoken: boolean): readonly string[] => languageChoices(spoken).map((choice: DropdownChoice): string => choice.label);

void test('every language is named in its own words, with nothing a computer might draw as something else', (): void => {
  assert.equal(languageChoices(false).length, LOCALES.length);
  labels(true).forEach((label: string): void => assert.match(label, /^\p{L}/u));
  labels(true).forEach((label: string): void => assert.doesNotMatch(label, /\p{Regional_Indicator}|\p{Extended_Pictographic}/u));
});

void test('typing the first letter of a language jumps to it', (): void => {
  const names: readonly string[] = labels(false);
  assert.equal(names[jumpTo(names, 0, 'd') ?? -1], 'Deutsch');
  assert.equal(names[jumpTo(names, 0, 'f') ?? -1], 'Français');
});

void test('chat can also translate into languages the game is not written in', (): void => {
  const more: readonly string[] = languageChoices(true).map((choice: DropdownChoice): string => choice.value);
  assert.equal(new Set(more).size, more.length);
  assert.ok(more.includes('it') && more.includes('pl'));
});

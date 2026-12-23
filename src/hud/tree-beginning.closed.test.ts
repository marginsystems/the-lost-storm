import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css: string = readFileSync(new URL('./tree-beginning.css', import.meta.url), 'utf8');

interface Rule {
  readonly selector: string;
  readonly body: string;
}

function rules(): readonly Rule[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((found: RegExpMatchArray): Rule => ({ selector: (found[1] ?? '').trim(), body: found[2] ?? '' }));
}

void test('the first choice takes a click only while the Skill Tree is open, so a click on the ground never picks a skill', (): void => {
  const taking: readonly Rule[] = rules().filter((rule: Rule): boolean => /pointer-events:\s*auto/.test(rule.body));
  assert.ok(taking.length > 0);
  for (const rule of taking) assert.match(rule.selector, /^\.tree-panel\.open /);
});

void test('the first choice is never visible by itself inside a closed Skill Tree', (): void => {
  for (const rule of rules()) assert.doesNotMatch(rule.body, /visibility:\s*visible/, rule.selector);
});

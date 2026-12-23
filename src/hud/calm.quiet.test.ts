import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CALM } from './calm.ts';

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

function opacityUnder(css: string, selector: string): number {
  const block: string | undefined = css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector);
  return Number(/opacity: ([\d.]+)/.exec(block?.split('{')[1] ?? '')?.[1] ?? '1');
}

void test('in a phone fight the quest and the menu rail step back but stay readable', (): void => {
  const quest: number = opacityUnder(read('./quests.css'), `body.touch .${CALM.underFireClass} > .hud-quests > .quest.in:not(.complete)`);
  const rail: number = opacityUnder(read('../mobile/touch-corner.css'), `body.touch .${CALM.underFireClass} > .tc-menu`);
  for (const opacity of [quest, rail]) assert.ok(opacity >= 0.3 && opacity <= 0.5, String(opacity));
});

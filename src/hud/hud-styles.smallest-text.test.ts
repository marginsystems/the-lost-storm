import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

interface SmallText {
  readonly selector: string;
  readonly size: number;
}

const SHEETS: readonly string[] = ['atlas', 'atlas-acts', 'aura-sign', 'banners', 'boss', 'boss-blow', 'boss-pieces', 'character', 'dialogue', 'fps', 'globes', 'hints', 'hud', 'hud-cluster', 'party', 'pause', 'quests', 'system-notice', 'target', 'volume', 'weapon-hud'];
const SMALLEST: number = 12;
const DRAWN_KEYS: ReadonlySet<string> = new Set<string>(['.menu-key', '.hud-menu .menu-key', '.slot-changes']);
const SIZE: RegExp = /font(?:-size)?:[^;]*?([\d.]+)px/;

function smallTextIn(sheet: string): readonly SmallText[] {
  return readFileSync(new URL(`./${sheet}.css`, import.meta.url), 'utf8')
    .split('}')
    .map((rule: string): SmallText => ({ selector: (rule.split('{').at(-2) ?? '').trim(), size: Number(SIZE.exec(rule.split('{').at(-1) ?? '')?.[1] ?? SMALLEST) }))
    .filter((text: SmallText): boolean => text.size > 0 && text.size < SMALLEST && !DRAWN_KEYS.has(text.selector));
}

void test('no words of the HUD are drawn smaller than 12 px, only the letters on a drawn key', (): void => {
  for (const sheet of SHEETS) assert.deepEqual(smallTextIn(sheet), [], sheet);
});

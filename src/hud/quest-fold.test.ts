import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { EntranceWrite } from './entrances.ts';
import { easeFrom, foldAway, QUEST_FOLD, wasSeen } from './quest-fold.ts';
import type { Foldable } from './quest-fold.ts';

const SECONDS: Readonly<Record<'frame' | 'slowFrame' | 'glimpse', number>> = { frame: 1 / 60, slowFrame: 0.133, glimpse: 0.5 };

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

interface Drawn {
  readonly line: Foldable;
  readonly drawn: string[];
}

function lineOf(height: number): Drawn {
  const drawn: string[] = [];
  const style: { marginBottom: string; transition: string } = { marginBottom: '', transition: '' };
  const line: Foldable = {
    offsetHeight: height,
    style,
    getBoundingClientRect: (): number => drawn.push(`${style.marginBottom} ${style.transition}`),
  };
  return { line, drawn };
}

function milliseconds(css: string, token: string): number {
  return Number(new RegExp(`${token}: (\\d+)ms`).exec(css)?.[1] ?? 'NaN');
}

void test('a quest that ends as the storm opens was never seen, one read for a moment was', (): void => {
  assert.equal(wasSeen(0), false);
  assert.equal(wasSeen(SECONDS.frame), false);
  assert.equal(wasSeen(SECONDS.slowFrame), false);
  assert.equal(wasSeen(SECONDS.glimpse), true);
});

void test('a finished quest gives up exactly its own height', (): void => {
  const { line } = lineOf(50);
  const fold: EntranceWrite = foldAway(line);
  assert.equal(line.style.marginBottom, '');
  fold();
  assert.equal(line.style.marginBottom, '-50px');
});

void test('a finished quest has faded and folded before it is taken out', (): void => {
  const springs: string = read('./hud.css');
  const rule: string = /\.quest\.complete \{([^}]*)\}/.exec(read('./quests.css'))?.[1] ?? '';
  assert.match(rule, /margin-bottom var\(--spring-smooth-ms\) var\(--spring-smooth\) var\(--spring-snappy-ms\)/);
  assert.ok(milliseconds(springs, '--spring-snappy-ms') + milliseconds(springs, '--spring-smooth-ms') < QUEST_FOLD.leaveMs);
});

void test('a longer or shorter step starts at the old height and eases to its own', (): void => {
  for (const [height, before, first] of [[51, 17, '-34px'], [17, 51, '34px']] as const) {
    const { line, drawn } = lineOf(height);
    easeFrom(line, before);
    assert.deepEqual(drawn, [`${first} none`]);
    assert.deepEqual(line.style, { marginBottom: '', transition: '' });
  }
});

void test('a step of the same height does not move', (): void => {
  const { line, drawn } = lineOf(34);
  easeFrom(line, 34);
  assert.deepEqual(drawn, []);
});

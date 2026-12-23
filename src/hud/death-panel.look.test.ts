import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

const css: string = read('./death.css');
const source: string = read('./death-panel.ts');

function ruleBody(selector: string): string {
  const block: string | undefined = css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector);
  return block === undefined ? '' : (block.split('{')[1] ?? '');
}

function after(selector: string): number {
  return Number(/--after: ([\d.]+)/.exec(ruleBody(selector))?.[1] ?? '1');
}

void test('the title, the cause and the choices arrive one after another', (): void => {
  const cause: number = after('.death-screen.visible .death-cause');
  const actions: number = after('.death-screen.visible .death-actions');
  assert.ok(cause > 1 && actions > cause, `${cause} then ${actions}`);
});

void test('the key on the death screen rests, so nothing loops behind the game while the hero lives', (): void => {
  assert.ok(ruleBody('.death-button .hg-face').includes('animation: none'));
});

void test('a thumb gets a choice tall enough to press and no key to look for', (): void => {
  assert.ok(ruleBody('body.touch .death-button').includes('min-height: 44px'));
  assert.ok(source.includes("entry.hint !== '' && !api.touch"));
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DEATH_LEAVING } from './death-leaving.ts';

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

const css: string = read('./death.css');
const springs: string = read('./hud.css');

function ruleBody(selector: string): string {
  const block: string | undefined = css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector);
  return block === undefined ? '' : (block.split('{')[1] ?? '');
}

void test('the cover is fully closed before the hero moves to the checkpoint', (): void => {
  assert.ok(ruleBody('.death-screen::after').includes('transition: opacity var(--spring-snappy-ms) var(--spring-snappy)'));
  assert.ok(ruleBody('.death-screen.closing::after').includes('opacity: 1'));
  const snappy: number = Number(/--spring-snappy-ms: (\d+)ms/.exec(springs)?.[1] ?? '0');
  assert.ok(snappy > 0 && DEATH_LEAVING.closeMs >= snappy, `${DEATH_LEAVING.closeMs} against ${snappy}`);
});

void test('the cover opens on the hero together with the screen, never in one frame', (): void => {
  const opening: string = ruleBody('.death-screen.closing:not(.visible)');
  assert.ok(opening.includes('opacity calc(var(--spring-smooth-ms) * 1.5) var(--spring-smooth)'), opening);
  assert.ok(opening.includes('visibility 0s linear calc(var(--spring-smooth-ms) * 1.5)'), opening);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css: string = readFileSync(new URL('./dialogue.css', import.meta.url), 'utf8');

function lastRuleOf(selector: string): string {
  const start: number = css.lastIndexOf(`\n${selector} {`);
  assert.ok(start >= 0, `${selector} has no rule of its own`);
  return css.slice(start, css.indexOf('}', start));
}

function alphas(selector: string): readonly number[] {
  return [...lastRuleOf(selector).matchAll(/rgba\(4, 7, 12, ([\d.]+)\)/g)].map((found: RegExpExecArray): number => Number(found[1]));
}

const SPOKEN_SHARE = 0.62;
const ROUNDING = 0.0006;

void test('the backdrop of a spoken line carries its strength in its colours, because a browser stops to build another program for a glow this long that also fades', (): void => {
  assert.doesNotMatch(lastRuleOf('.hud-bark::before'), /opacity/);
});

void test('the backdrop of a spoken line is the backdrop of a conversation at 62 percent', (): void => {
  const spoken: readonly number[] = alphas('.hud-bark::before');
  const talk: readonly number[] = alphas('.hud-dialogue::before');
  assert.ok(talk.length > 1);
  assert.equal(spoken.length, talk.length);
  for (const [index, alpha] of talk.entries()) assert.ok(Math.abs((spoken[index] ?? 1) - alpha * SPOKEN_SHARE) <= ROUNDING, `stop ${index}`);
});

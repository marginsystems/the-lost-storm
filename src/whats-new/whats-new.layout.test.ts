import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

function headBefore(css: string, rule: string): string {
  const at: number = css.indexOf(rule);
  assert.ok(at > 0, `${rule} is missing`);
  return css.slice(css.lastIndexOf('@media', at) + '@media'.length, css.indexOf('{', css.lastIndexOf('@media', at))).trim();
}

void test('the notice is short wherever the logo and Enter stand on the left, so it can never cover them', (): void => {
  const aside: string = headBefore(read('../title-page.css'), '--aside: calc(');
  const short: string = headBefore(read('./whats-new.css'), '.whats-new-summary,\n  .whats-new-lines {\n    display: none;');
  const queries: readonly string[] = short.split(',').map((query: string): string => query.trim());
  for (const query of aside.split(',')) assert.ok(queries.includes(query.trim()), `the notice stays tall at ${query.trim()}`);
});

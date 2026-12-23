import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

function headBefore(css: string, rule: string): string {
  const at: number = css.indexOf(rule);
  assert.ok(at > 0, `${rule} is missing`);
  const head: number = css.lastIndexOf('@media', at) + '@media'.length;
  return css.slice(head, css.indexOf('{', head)).trim();
}

void test('the notice stands on the right wherever the logo and Enter stand on the left, so it can never cover them', (): void => {
  const aside: string = headBefore(read('../title-page.css'), '--aside: calc(');
  const right: string = headBefore(read('./whats-new.css'), 'left: auto;');
  const shapes: readonly string[] = [...aside.matchAll(/min-aspect-ratio: [\d/]+/g)].map((found: RegExpMatchArray): string => found[0]);
  assert.equal(shapes.length, 2);
  for (const shape of shapes) assert.ok(right.includes(shape), `the notice stays on the left at ${shape}`);
});

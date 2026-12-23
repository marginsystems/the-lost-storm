import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const RULE: RegExp = /([^{}]+)\{([^{}]*)\}/g;
const WHOLE: RegExp = /(?:^|[;\s])transform\s*:/;
const PART: RegExp = /(?:^|[;\s])(?:translate|scale|rotate)\s*:/;

function stylesheets(dir: string): readonly string[] {
  return readdirSync(dir).flatMap((name: string): readonly string[] => {
    const path: string = join(dir, name);
    if (statSync(path).isDirectory()) return stylesheets(path);
    return name.endsWith('.css') ? [path] : [];
  });
}

function mixed(css: string): readonly string[] {
  return [...css.matchAll(RULE)].filter((rule: RegExpMatchArray): boolean => WHOLE.test(rule[2] ?? '') && PART.test(rule[2] ?? '')).map((rule: RegExpMatchArray): string => (rule[1] ?? '').trim().replace(/\s+/g, ' '));
}

void test('the motion guard sees a rule and a keyframe that mix the two ways to move', (): void => {
  assert.deepEqual(mixed('.a { translate: none; transform: scale(2); }'), ['.a']);
  assert.deepEqual(mixed('@keyframes b { from { scale: 0.7; transform: none } }'), ['from']);
  assert.deepEqual(mixed('.c { transform: none; transform-origin: left; transition: transform 1s, translate 1s; } .d { translate: 0 4px; }'), []);
});

void test('no rule sets transform together with translate, scale or rotate, because the build keeps only one of them', (): void => {
  const found: readonly string[] = stylesheets('src').flatMap((path: string): readonly string[] => mixed(readFileSync(path, 'utf8')).map((selector: string): string => `${path}: ${selector}`));
  assert.deepEqual(found, [], 'move the element with transform alone, or with translate, scale and rotate alone');
});

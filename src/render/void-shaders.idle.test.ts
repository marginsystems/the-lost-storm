import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GROUND_FRAGMENT, MIST_FRAGMENT } from './void-shaders.ts';

function mainOf(shader: string): string {
  return shader.slice(shader.indexOf('void main()'));
}

function withoutBlocks(source: string, condition: string): string {
  const opening: string = `if (${condition}) {`;
  let rest: string = source;
  let kept: string = '';
  for (let at: number = rest.indexOf(opening); at >= 0; at = rest.indexOf(opening)) {
    kept += rest.slice(0, at);
    let depth: number = 1;
    let end: number = at + opening.length;
    while (depth > 0 && end < rest.length) {
      if (rest[end] === '{') depth += 1;
      if (rest[end] === '}') depth -= 1;
      end += 1;
    }
    rest = rest.slice(end);
  }
  return kept + rest;
}

void test('with no shore in the zone neither the floor nor the mist reads noise for a shoreline', (): void => {
  for (const shader of [GROUND_FRAGMENT, MIST_FRAGMENT]) {
    const main: string = mainOf(shader);
    assert.ok(main.includes('uShore.zw) + (voidFbm('));
    assert.ok(!withoutBlocks(main, 'uShoreLook.y > 0.0').includes('uShore.zw) + (voidFbm('));
  }
});

void test('with no exit light in the zone neither the floor nor the mist works out how it scatters', (): void => {
  const mist: string = mainOf(MIST_FRAGMENT);
  assert.ok(mist.includes('lightScatter('));
  assert.ok(!withoutBlocks(mist, 'uLight.z > 0.0').includes('lightScatter('));
  assert.match(mainOf(GROUND_FRAGMENT), /float glow = uLight\.z > 0\.0 \? lightScatter\(/);
});

void test('a mist eddy that has died turns nothing and is passed over', (): void => {
  const swirl: string = MIST_FRAGMENT.slice(MIST_FRAGMENT.indexOf('vec2 voidSwirl('), MIST_FRAGMENT.indexOf('void main()'));
  assert.ok(swirl.indexOf('if (eddy.z * eddy.w == 0.0) continue;') > 0);
  assert.ok(swirl.indexOf('continue;') < swirl.indexOf('exp('));
});

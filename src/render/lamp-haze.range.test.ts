import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAMP_SCATTER } from './lamp-haze.ts';

void test('lamp haze drops only rays behind a surface or beyond both falloffs', (): void => {
  const limit: number = Number(/if \(d2 > ([\d.]+)\) continue/.exec(LAMP_SCATTER)?.[1]);
  const glow: RegExpExecArray | null = /exp2\(-([\d.]+) \* d2 \* ([\d.]+)\)/.exec(LAMP_SCATTER);
  assert.ok(limit > 1 && glow);
  assert.equal(Math.fround(2 ** (-Number(glow[1]) * limit * Number(glow[2]))), 0);
  const near: string | undefined = /if \(depth - along <= (-[\d.]+)\) continue/.exec(LAMP_SCATTER)?.[1];
  assert.ok(near !== undefined && LAMP_SCATTER.includes('smoothstep(' + near + ','));
});

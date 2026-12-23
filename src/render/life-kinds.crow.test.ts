import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { LIFE } from './life-data.ts';
import type { LifeKind } from './life-kinds.ts';

void test('a crow is dark but not black, so its back catches the light and its feathers can be told apart', (): void => {
  const crow: LifeKind | undefined = LIFE.kinds.get('crow');
  if (crow === undefined) throw new Error('no crow');
  const { r, g, b }: Color = new Color(crow.colour);
  const light: number = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  assert.ok(light > 0.03 && light < 0.08, `${light}`);
  assert.ok(b > r);
});

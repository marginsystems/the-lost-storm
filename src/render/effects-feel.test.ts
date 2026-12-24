import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCombatFeel } from './effects-feel.ts';

void test('a marked moment is taken once and then cleared', (): void => {
  const feel = createCombatFeel({ punch: (): void => undefined });
  assert.equal(feel.take(), null);
  feel.mark();
  assert.equal(feel.take(), 'kill');
  assert.equal(feel.take(), null);
});

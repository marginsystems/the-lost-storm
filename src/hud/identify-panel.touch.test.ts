import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

void test('on a phone only the button with the price spends gold at the appraiser', (): void => {
  const panel: string = readFileSync(new URL('./identify-panel.ts', import.meta.url), 'utf8');
  assert.ok(panel.includes("button.addEventListener('click', identify);"));
  assert.ok(!panel.includes("view.cell.addEventListener('click', identify);"));
  assert.ok(panel.includes('if (!context.api.touch) identify();'));
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { hudSeen } from './hud-gate.ts';

void test('the turn-your-phone card is not used up while the opening still hides every card', (): void => {
  for (const hidden of ['closed', 'closing']) assert.equal(hudSeen(hidden), false, hidden);
  for (const seen of ['opening', 'open', undefined]) assert.equal(hudSeen(seen), true, seen);
  const card: string = readFileSync(new URL('../mobile/rotate-hint.ts', import.meta.url), 'utf8');
  assert.ok(card.includes("hudSeen(document.body.dataset['hudGate'])"));
  assert.ok(card.includes("GATE_ATTRIBUTE: string = 'data-hud-gate'") && card.includes("['class', GATE_ATTRIBUTE]"));
});

void test('an upright screen shows no border lines or half a compass across the middle of the world map', (): void => {
  const atlas: string = readFileSync(new URL('./atlas.css', import.meta.url), 'utf8');
  assert.match(atlas, /@media \(max-aspect-ratio: 4 \/ 5\) \{\s*\.atlas-frame,\s*\.atlas-rose \{\s*visibility: hidden;/);
});

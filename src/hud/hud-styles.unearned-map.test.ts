import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function css(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

void test('before the minimap is earned a phone keeps the quest lines at their own place below the notch', (): void => {
  assert.match(css('../minimap/minimap.css'), /body\.touch\[data-hud-show\]:not\(\[data-hud-show~='minimap'\]\) \.hud > \.hud-quests \{\s*top: var\(--ph-quests-without-map/);
});

void test('on a phone held sideways the world map legend is one row under the land, not a column over a place', (): void => {
  const sideways: string = css('../mobile/touch.css').split('@media (max-height: 500px) {\n  body.touch .atlas-legend {')[1]?.split('}')[0] ?? '';
  assert.match(sideways, /top: auto;/);
  assert.match(sideways, /flex-flow: row wrap;/);
});

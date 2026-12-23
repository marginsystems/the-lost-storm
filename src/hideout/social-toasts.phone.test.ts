import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const SHEET: string = readFileSync(new URL('./social-toasts.css', import.meta.url), 'utf8');
const CARDS: string = readFileSync(new URL('../mobile/touch-cards.css', import.meta.url), 'utf8');

void test('on an upright phone a friend notice stands above the hint line, not over the life orb and the map', (): void => {
  const upright: string = SHEET.split('@media (orientation: portrait)')[1] ?? '';
  const rule: string = /body\.touch \.hud \.social-toasts \{([^}]*)\}/.exec(upright)?.[1] ?? '';
  assert.match(rule, /top: auto;/);
  assert.match(rule, /bottom: var\(--ph-toast-bottom/);
  assert.match(rule, /flex-direction: column-reverse;/);
});

void test('the small cards give their place to a friend notice', (): void => {
  const rule: string | undefined = CARDS.split('}').find((part: string): boolean => part.includes(':has(> .social-toasts > .social-toast:not(.leaving))'));
  assert.match(rule ?? '', /opacity: 0;/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

void test('the phone counts unspent points on its skill tree button with the same badge as the desktop', (): void => {
  assert.ok(read('../mobile/touch-points.ts').includes("import { createCountBadge, nextCalling } from '../hud/menu.ts';"));
  assert.ok(read('../mobile/touch-menu.ts').includes("if (item.panel === 'tree') points.dress(button);"));
  assert.ok(read('../mobile/touch-points.ts').includes('nextCalling(calling, held, points, root.querySelector(TOUCH_POINTS.open) !== null)'));
  assert.ok(read('../mobile/touch-ui.ts').includes('points.show(player.skillPoints);'));
});

void test('the button warms and cools on a spring while points wait', (): void => {
  const css: string = read('../mobile/touch-points.css');
  assert.match(css, /\.tc-menu-btn svg \{\s*transition: background-color var\(--spring-smooth-ms\) var\(--spring-smooth\);/);
  assert.match(css, /\.tc-menu-btn\.calling svg \{\s*background-color:/);
  assert.match(css, /\.tc-menu-btn > \.menu-badge \{/);
});

void test('the menu buttons leave while a panel fills the phone, so none of them shines through it', (): void => {
  const css: string = read('../mobile/touch-sheet.css');
  const filled: string = css.split('@media (max-width: 900px), (max-height: 500px) {')[1] ?? '';
  assert.match(filled, /\.hud-panel\.open\) \.tc-menu \{\s*opacity: 0;\s*pointer-events: none;/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillMod } from '../../sim/content/types.ts';
import { PLACE_GLOW, PLACE_SHAPES, placeGlow, placeMask, placeShape } from './tree-shape.ts';

const content: Content = loadContent();

function svgOf(image: string): string {
  const match: RegExpMatchArray | null = /^url\("data:image\/svg\+xml,(.+)"\)$/.exec(image);
  assert.ok(match !== null, image);
  const encoded: string | undefined = match[1];
  assert.ok(encoded !== undefined);
  return decodeURIComponent(encoded);
}

void test('a place whose first gift is longer skills wears the hourglass', (): void => {
  let seen: number = 0;
  for (const node of content.skillTree) {
    const first: SkillMod | undefined = node.skillMods[0];
    if (node.statMods.length > 0 || first === undefined || first.field !== 'durationPercent' || first.value <= 0) continue;
    if (node.unlock !== null || node.kind === 'keystone' || node.variants.length > 0) continue;
    assert.equal(placeShape(content, node), 'hourglass', node.id);
    seen += 1;
  }
  assert.ok(seen >= 10, `${seen} duration places`);
});

void test('the hourglass is two glasses meeting tip to tip at a narrow waist', (): void => {
  const svg: string = svgOf(placeMask('hourglass'));
  const path: RegExpMatchArray | null = /d='([^']+)'/.exec(svg);
  assert.ok(path !== null);
  assert.match(path[1] ?? '', /L43 50L/);
  assert.match(path[1] ?? '', /L57 50L/);
});

void test('every shape has a mask and a soft glow drawn from the same outline, padded past it', (): void => {
  for (const shape of PLACE_SHAPES) {
    const mask: string = svgOf(placeMask(shape));
    const glow: string = svgOf(placeGlow(shape));
    const outline: string | undefined = /d='([^']+)'/.exec(mask)?.[1];
    assert.ok(outline !== undefined, shape);
    assert.ok(glow.includes(`d='${outline}'`), shape);
    assert.match(glow, /feGaussianBlur/);
    assert.ok(glow.includes(`viewBox='${-PLACE_GLOW.pad} ${-PLACE_GLOW.pad} ${100 + PLACE_GLOW.pad * 2} ${100 + PLACE_GLOW.pad * 2}'`), shape);
  }
});

void test('a shaped place throws its dark back glow in its own outline, never the round one', (): void => {
  const css: string = readFileSync(new URL('./tree-shape.css', import.meta.url), 'utf8');
  assert.match(css, new RegExp(`\\.tree-socket\\.shaped::before,\\s+\\.tree-socket\\.shaped\\.available::after \\{\\s+inset: -${PLACE_GLOW.pad}%;`));
  assert.match(css, /mask: var\(--place-glow\) center \/ 100% 100% no-repeat;/);
  const shapedBefore: string = css.slice(css.indexOf('.tree-socket.shaped::before'));
  assert.doesNotMatch(shapedBefore, /radial-gradient\(circle/);
});

void test('an ability square and a keystone diamond throw a glow of their own shape', (): void => {
  const storm: string = readFileSync(new URL('./chart-storm.css', import.meta.url), 'utf8');
  const capstone: string = readFileSync(new URL('./tree-capstone.css', import.meta.url), 'utf8');
  assert.match(storm, /\.tree-socket\.ability::before \{[^}]*border-radius: 9px;/);
  assert.match(storm, /\.tree-socket\.keystone::before \{[^}]*transform: rotate\(45deg\);/);
  assert.match(capstone, /\.tree-socket\.capstone::before \{[^}]*transform: rotate\(45deg\);/);
  assert.doesNotMatch(capstone, /radial-gradient\(circle/);
  for (const node of content.skillTree) if (node.mastery !== null) assert.equal(node.kind, 'keystone', node.id);
});
